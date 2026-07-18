import { query } from '../config/db.js';
import { getIo } from '../sockets/index.js';
import { sendEmail } from './email.service.js';

// The one shared place a notification gets created — replaces the two
// previously-duplicated raw INSERTs (automation.service.js,
// metaLeads.service.js), same "one shared place" principle as
// ingestLead/logSync/routeLead elsewhere in this app.
export async function notifyUser(userId, { title, body = null, link = null }) {
  const { rows } = await query(
    `INSERT INTO notifications (user_id, title, body, link)
     VALUES ($1, $2, $3, $4)
     RETURNING id, title, body, link, is_read, created_at`,
    [userId, title, body, link]
  );
  const notification = rows[0];

  // Reuses the per-user room every socket already joins on connect
  // (sockets/index.js: socket.join(`user:${socket.user.id}`)) — same
  // pattern already used by ai.controller.js's ai:token streaming. No
  // new socket infrastructure needed.
  getIo()?.to(`user:${userId}`).emit('notification:new', notification);

  // Fire-and-forget, deliberately not awaited: notifyUser is called from
  // hot paths (a Meta webhook handler, a synchronous automation-rule
  // execution) where a slow/unreachable SMTP server must never add
  // latency to the caller — the in-app row + socket emit above have
  // already fully succeeded regardless of what happens here.
  // maybeEmailUser never throws, so this can't produce an unhandled
  // rejection even without the .catch, but the .catch is kept as a
  // second line of defense against an unexpected error inside it.
  maybeEmailUser(userId, title, body).catch((err) => {
    console.error('[notifications] email dispatch failed:', err.message);
  });

  return notification;
}

async function maybeEmailUser(userId, title, body) {
  const { rows } = await query('SELECT email, email_notifications_enabled FROM users WHERE id = $1', [userId]);
  const user = rows[0];
  if (!user?.email_notifications_enabled) return;
  const result = await sendEmail({ to: user.email, subject: title, text: body || title });
  if (!result.sent) {
    console.warn(`[notifications] email not sent to ${user.email}: ${result.reason}`);
  }
}
