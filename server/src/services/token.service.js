import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email, organizationId: user.organization_id ?? user.organizationId ?? null },
    env.jwt.accessSecret,
    { expiresIn: env.jwt.accessExpiresIn }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwt.accessSecret);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function expiresInToDate(expiresIn) {
  const match = /^(\d+)([smhd])$/.exec(expiresIn);
  const now = Date.now();
  if (!match) return new Date(now + 7 * 24 * 60 * 60 * 1000);
  const [, amount, unit] = match;
  const multipliers = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return new Date(now + Number(amount) * multipliers[unit]);
}

export async function issueRefreshToken(userId) {
  const token = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = expiresInToDate(env.jwt.refreshExpiresIn);

  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt]
  );

  return token;
}

// Two concurrent requests reading the same still-valid refresh cookie
// (a second browser tab, or ProtectedRoute's mount-time refresh racing
// the axios interceptor's own 401-triggered refresh) both reach here
// with the same token — the first rotates it, and the second, arriving
// moments later, would otherwise find it already revoked and bounce a
// legitimately-authenticated user to /login. This grace window absorbs
// that: a token revoked less than REFRESH_GRACE_MS ago is treated as a
// benign race, not a stale/replayed one, and still gets a fresh session.
const REFRESH_GRACE_MS = 10_000;

export async function rotateRefreshToken(oldToken) {
  const tokenHash = hashToken(oldToken);

  const { rows } = await query(
    `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked_at, u.email, u.role, u.organization_id
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     WHERE rt.token_hash = $1`,
    [tokenHash]
  );

  const record = rows[0];
  if (!record || new Date(record.expires_at) < new Date()) {
    return null;
  }

  if (record.revoked_at) {
    const revokedMsAgo = Date.now() - new Date(record.revoked_at).getTime();
    if (revokedMsAgo > REFRESH_GRACE_MS) return null; // genuinely stale/replayed — reject as before
  } else {
    await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1`, [record.id]);
  }

  const newRefreshToken = await issueRefreshToken(record.user_id);
  const accessToken = signAccessToken({ id: record.user_id, role: record.role, email: record.email, organization_id: record.organization_id });

  return { accessToken, refreshToken: newRefreshToken, userId: record.user_id };
}

export async function revokeRefreshToken(token) {
  const tokenHash = hashToken(token);
  await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1`, [tokenHash]);
}
