import { z } from 'zod';
import { query } from '../config/db.js';
import { createUser, verifyCredentials, getUserById, updateWakeWord, updateNotificationPreferences } from '../services/auth.service.js';
import {
  signAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
} from '../services/token.service.js';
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

const registerSchema = z.object({
  name: z.string().min(2).max(150),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['owner', 'admin', 'employee']).optional(),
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
  res.status(201).json({ user, accessToken });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await verifyCredentials(email, password);

  const accessToken = signAccessToken(user);
  const refreshToken = await issueRefreshToken(user.id);

  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions);
  res.json({ user, accessToken });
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
  res.json({ user });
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
