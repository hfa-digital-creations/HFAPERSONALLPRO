import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transporter = null;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.email.host,
      port: env.email.port,
      secure: env.email.port === 465,
      auth: { user: env.email.user, pass: env.email.pass },
    });
  }
  return transporter;
}

// Same graceful-degradation shape as research.service.js's Tavily check —
// never throws. Missing SMTP config and a real send failure both return
// {sent: false, reason} so a caller (notification.service.js's
// maybeEmailUser) can log it without an email problem ever blocking
// whatever already-successful thing triggered the send attempt.
// attachments is optional and backward-compatible (existing callers
// never pass it) — nodemailer's own attachment shape ([{filename,
// content}], content as a Buffer), added for the Client Payment
// Automation template's "email the receipt PDF" step. html is likewise
// optional and backward-compatible — nodemailer sends a multipart
// message when both text and html are present (userInvite.service.js's
// invite email is the first caller to pass it), falling back to
// text-only for every existing caller that doesn't.
export async function sendEmail({ to, subject, text, html, attachments }) {
  if (!env.email.host || !env.email.user || !env.email.pass) {
    return { sent: false, reason: 'SMTP not configured' };
  }
  try {
    await getTransporter().sendMail({ from: env.email.from || env.email.user, to, subject, text, html, attachments });
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}
