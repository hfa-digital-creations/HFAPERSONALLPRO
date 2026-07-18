import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { ApiError } from '../utils/apiError.js';

export async function createUser({ name, email, password, role = 'employee' }) {
  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length > 0) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const { rows } = await query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, role, avatar_url, wake_word, email_notifications_enabled, created_at`,
    [name, email, passwordHash, role]
  );

  return rows[0];
}

export async function verifyCredentials(email, password) {
  const { rows } = await query(
    `SELECT id, name, email, password_hash, role, avatar_url, wake_word, email_notifications_enabled, is_active
     FROM users WHERE email = $1`,
    [email]
  );
  const user = rows[0];
  if (!user || !user.is_active) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    throw new ApiError(401, 'Invalid email or password');
  }

  delete user.password_hash;
  return user;
}

export async function getUserById(id) {
  const { rows } = await query(
    `SELECT id, name, email, role, avatar_url, wake_word, email_notifications_enabled, created_at FROM users WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function updateWakeWord(id, wakeWord) {
  const { rows } = await query(
    `UPDATE users SET wake_word = $2 WHERE id = $1
     RETURNING id, name, email, role, avatar_url, wake_word, email_notifications_enabled, created_at`,
    [id, wakeWord]
  );
  if (!rows[0]) throw new ApiError(404, 'User not found');
  return rows[0];
}

export async function updateNotificationPreferences(id, emailNotificationsEnabled) {
  const { rows } = await query(
    `UPDATE users SET email_notifications_enabled = $2 WHERE id = $1
     RETURNING id, name, email, role, avatar_url, wake_word, email_notifications_enabled, created_at`,
    [id, emailNotificationsEnabled]
  );
  if (!rows[0]) throw new ApiError(404, 'User not found');
  return rows[0];
}
