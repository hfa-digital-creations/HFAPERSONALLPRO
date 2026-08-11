import { z } from 'zod';
import { query } from '../config/db.js';
import { createUser, verifyCredentials, getUserById, updateWakeWord, updateNotificationPreferences } from '../services/auth.service.js';
import {
  signAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
} from '../services/token.service.js';
import { getInvitePreview, acceptInvite } from '../services/userInvite.service.js';
import { getEffectiveFeatureMap } from '../services/featureAccess.service.js';
import { getEffectivePermissions } from '../services/permissions.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const isProd = process.env.NODE_ENV === 'production';

const REFRESH_COOKIE = 'hfa_refresh_token';
const cookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: 'lax',
  path: '/api/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};
const { maxAge, ...clearCookieOptions } = cookieOptions;

// The full permission grid is included here (not fetched separately) so
// the frontend's can()/hasPermission() helpers (client/src/lib/rbac.ts)
// have the complete picture from the moment a session starts, without a
// dedicated request per checkbox.
async function withDisabledFeatures(user) {
  const [featureMap, permissions] = await Promise.all([
    getEffectiveFeatureMap(user.id, user.role),
    getEffectivePermissions(user.id, user.role),
  ]);
  const disabledFeatures = Object.entries(featureMap)
    .filter(([, enabled]) => !enabled)
    .map(([key]) => key);
  return { ...user, disabledFeatures, permissions };
}

// Public self-registration always creates a plain 'employee' account —
// elevated roles (owner/admin/super_admin) can only be granted by a
// super admin, either directly or via the invite-accept flow
// (userInvite.service.js). Never trust a client-supplied role here.
const registerSchema = z.object({
  name: z.string().min(2).max(150),
  email: z.string().email(),
  password: z.string().min(8),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const register = asyncHandler(async (req, res) => {
  const body = registerSchema.parse(req.body);
  const user = await createUser(body);

  const accessToken = signAccessToken(user);
  const refreshToken = await issueRefreshToken(user.id);

  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions);
  res.status(201).json({ user: await withDisabledFeatures(user), accessToken });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await verifyCredentials(email, password);

  const accessToken = signAccessToken(user);
  const refreshToken = await issueRefreshToken(user.id);

  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions);
  res.json({ user: await withDisabledFeatures(user), accessToken });
});

export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) {
    throw new ApiError(401, 'No refresh token provided');
  }

  const result = await rotateRefreshToken(token);
  if (!result) {
    res.clearCookie(REFRESH_COOKIE, clearCookieOptions);
    throw new ApiError(401, 'Refresh token is invalid or expired');
  }

  res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions);
  res.json({ accessToken: result.accessToken });
});

export const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (token) {
    await revokeRefreshToken(token);
  }
  res.clearCookie(REFRESH_COOKIE, clearCookieOptions);
  res.status(204).send();
});

export const me = asyncHandler(async (req, res) => {
  const user = await getUserById(req.user.id);
  if (!user) throw new ApiError(404, 'User not found');
  res.json({ user: await withDisabledFeatures(user) });
});

export const getInviteInfo = asyncHandler(async (req, res) => {
  const invite = await getInvitePreview(req.params.token);
  res.json({ invite });
});

const acceptInviteSchema = z.object({ password: z.string().min(8) });

export const acceptUserInvite = asyncHandler(async (req, res) => {
  const { password } = acceptInviteSchema.parse(req.body);
  const user = await acceptInvite(req.params.token, password);

  const accessToken = signAccessToken(user);
  const refreshToken = await issueRefreshToken(user.id);

  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions);
  res.status(201).json({ user: await withDisabledFeatures(user), accessToken });
});

const wakeWordSchema = z.object({ wakeWord: z.string().min(2).max(50) });

export const setWakeWord = asyncHandler(async (req, res) => {
  const { wakeWord } = wakeWordSchema.parse(req.body);
  const user = await updateWakeWord(req.user.id, wakeWord);
  res.json({ user });
});

const notificationPreferencesSchema = z.object({ emailNotificationsEnabled: z.boolean() });

export const setNotificationPreferences = asyncHandler(async (req, res) => {
  const { emailNotificationsEnabled } = notificationPreferencesSchema.parse(req.body);
  const user = await updateNotificationPreferences(req.user.id, emailNotificationsEnabled);
  res.json({ user });
});

export const listUsers = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT id, name, email, role, is_active FROM users ORDER BY name ASC');
  res.json({ users: rows });
});
