import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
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

export async function rotateRefreshToken(oldToken) {
  const tokenHash = hashToken(oldToken);

  const { rows } = await query(
    `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked_at, u.email, u.role
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     WHERE rt.token_hash = $1`,
    [tokenHash]
  );

  const record = rows[0];
  if (!record || record.revoked_at || new Date(record.expires_at) < new Date()) {
    return null;
  }

  await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1`, [record.id]);

  const newRefreshToken = await issueRefreshToken(record.user_id);
  const accessToken = signAccessToken({ id: record.user_id, role: record.role, email: record.email });

  return { accessToken, refreshToken: newRefreshToken, userId: record.user_id };
}

export async function revokeRefreshToken(token) {
  const tokenHash = hashToken(token);
  await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1`, [tokenHash]);
}
