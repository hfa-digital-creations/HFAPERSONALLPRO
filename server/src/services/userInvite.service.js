import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../config/db.js';
import { sendEmail } from './email.service.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';
import { autoAssignUnassignedTasks } from './projectAutoCreate.service.js';

const INVITE_TTL_DAYS = 7;

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function buildAcceptUrl(token) {
  return `${env.clientUrl}/accept-invite?token=${token}`;
}

const ROLE_LABELS = { super_admin: 'Super Admin', owner: 'Owner', admin: 'Admin', employee: 'Employee' };

// Plain HTML/inline-CSS, no templating engine — this is the one
// transactional email in the app, not worth a dependency. Matches the
// orange-gradient branding used across the login/register pages.
function buildInviteEmailHtml({ name, role, orgName, acceptUrl }) {
  const roleLabel = ROLE_LABELS[role] || role;
  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#0b0d12;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#12151c;border:1px solid #262b36;border-radius:12px;overflow:hidden;">
        <tr><td style="padding:28px 32px 0 32px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#f97316,#f59e0b);text-align:center;vertical-align:middle;font-weight:800;color:#fff;font-size:16px;">H</td>
            <td style="padding-left:10px;font-size:14px;font-weight:600;color:#e5e7eb;">HFA OS</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:24px 32px 8px 32px;">
          <h1 style="margin:0;font-size:19px;color:#f3f4f6;">You're invited to HFA OS</h1>
        </td></tr>
        <tr><td style="padding:0 32px 4px 32px;color:#9ca3af;font-size:14px;line-height:1.6;">
          Hi ${name},<br/><br/>
          ${orgName ? `${orgName} has` : 'You have'} invited you to join HFA OS as an <strong style="color:#e5e7eb;">${roleLabel}</strong>.
          Click below to verify your email and set a password.
        </td></tr>
        <tr><td style="padding:24px 32px;">
          <a href="${acceptUrl}" style="display:inline-block;background:linear-gradient(135deg,#f97316,#f59e0b);color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">Accept Invite &amp; Set Password</a>
        </td></tr>
        <tr><td style="padding:0 32px 28px 32px;color:#6b7280;font-size:12px;line-height:1.6;">
          This link expires in ${INVITE_TTL_DAYS} days. If the button doesn't work, copy this link:<br/>
          <span style="word-break:break-all;color:#9ca3af;">${acceptUrl}</span>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// SMTP is optional in this environment (see email.service.js) — when it's
// not configured, sendEmail no-ops and the invite is still fully usable:
// the accept link is returned to the inviter in the API response so
// it can be shared manually, same "degrade, don't fail" posture as every
// other optional integration in this app (Razorpay, Tavily, etc.).
export async function createInvite({ email, name, role = 'employee', designationId, projectId, organizationId, invitedBy }) {
  const normalizedEmail = email.trim().toLowerCase();

  const { rows: existingUser } = await query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
  if (existingUser.length > 0) {
    throw new ApiError(409, 'A user with this email already exists');
  }

  const { rows: existingInvite } = await query(
    `SELECT id FROM user_invites WHERE email = $1 AND status = 'pending' AND expires_at > now()`,
    [normalizedEmail]
  );
  if (existingInvite.length > 0) {
    throw new ApiError(409, 'A pending invite already exists for this email');
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

  const { rows } = await query(
    `INSERT INTO user_invites (email, name, role, designation_id, project_id, organization_id, invited_by, token, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [normalizedEmail, name, role, designationId || null, projectId || null, organizationId || null, invitedBy, token, expiresAt]
  );
  const invite = rows[0];

  let orgName = null;
  if (organizationId) {
    const { rows: orgRows } = await query('SELECT name FROM organizations WHERE id = $1', [organizationId]);
    orgName = orgRows[0]?.name ?? null;
  }

  const acceptUrl = buildAcceptUrl(token);
  const emailResult = await sendEmail({
    to: normalizedEmail,
    subject: "You've been invited to HFA OS",
    text: `Hi ${name},\n\n${orgName ? `${orgName} has` : 'You have'} invited you to join HFA OS as ${role}. Click the link below to verify your email and set a password:\n\n${acceptUrl}\n\nThis link expires in ${INVITE_TTL_DAYS} days.`,
    html: buildInviteEmailHtml({ name, role, orgName, acceptUrl }),
  });

  return { invite, acceptUrl, emailSent: emailResult.sent };
}

export async function listInvites({ organizationId } = {}) {
  const params = [];
  let where = '';
  if (organizationId) {
    params.push(organizationId);
    where = `WHERE ui.organization_id = $1`;
  }
  const { rows } = await query(
    `SELECT ui.*, u.name AS invited_by_name, p.name AS project_name, o.name AS organization_name
     FROM user_invites ui
     LEFT JOIN users u ON u.id = ui.invited_by
     LEFT JOIN projects p ON p.id = ui.project_id
     LEFT JOIN organizations o ON o.id = ui.organization_id
     ${where}
     ORDER BY ui.created_at DESC`,
    params
  );
  return rows;
}

export async function getInviteById(inviteId) {
  const { rows } = await query('SELECT * FROM user_invites WHERE id = $1', [inviteId]);
  return rows[0] || null;
}

export async function revokeInvite(inviteId) {
  const { rows } = await query(
    `UPDATE user_invites SET status = 'revoked' WHERE id = $1 AND status = 'pending' RETURNING *`,
    [inviteId]
  );
  if (!rows[0]) throw new ApiError(404, 'Pending invite not found');
  return rows[0];
}

export async function getInvitePreview(token) {
  const { rows } = await query(
    `SELECT ui.id, ui.email, ui.name, ui.role, ui.status, ui.expires_at, p.name AS project_name, o.name AS organization_name
     FROM user_invites ui
     LEFT JOIN projects p ON p.id = ui.project_id
     LEFT JOIN organizations o ON o.id = ui.organization_id
     WHERE ui.token = $1`,
    [token]
  );
  const invite = rows[0];
  if (!invite) throw new ApiError(404, 'Invite not found');
  if (invite.status !== 'pending') throw new ApiError(410, `This invite has already been ${invite.status}`);
  if (new Date(invite.expires_at) < new Date()) throw new ApiError(410, 'This invite has expired');
  return invite;
}

export async function acceptInvite(token, password) {
  const user = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM user_invites WHERE token = $1 FOR UPDATE`,
      [token]
    );
    const invite = rows[0];
    if (!invite) throw new ApiError(404, 'Invite not found');
    if (invite.status !== 'pending') throw new ApiError(410, `This invite has already been ${invite.status}`);
    if (new Date(invite.expires_at) < new Date()) throw new ApiError(410, 'This invite has expired');

    const passwordHash = await bcrypt.hash(password, 10);
    const { rows: userRows } = await client.query(
      `INSERT INTO users (name, email, password_hash, role, organization_id, email_verified)
       VALUES ($1, $2, $3, $4, $5, true)
       RETURNING id, name, email, role, organization_id, avatar_url, wake_word, email_notifications_enabled, created_at`,
      [invite.name, invite.email, passwordHash, invite.role, invite.organization_id]
    );
    const user = userRows[0];

    if (invite.designation_id) {
      await client.query(
        `INSERT INTO employees (user_id, name, email, designation_id, status)
         VALUES ($1, $2, $3, $4, 'active')`,
        [user.id, invite.name, invite.email, invite.designation_id]
      );
    }

    if (invite.project_id) {
      await client.query(
        `INSERT INTO project_members (project_id, user_id, added_by)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [invite.project_id, user.id, invite.invited_by]
      );
    }

    await client.query(
      `UPDATE user_invites SET status = 'accepted', accepted_at = now(), created_user_id = $2 WHERE id = $1`,
      [invite.id, user.id]
    );

    return { ...user, __projectId: invite.project_id };
  });

  const { __projectId: projectId, ...userFields } = user;
  if (projectId) {
    try {
      await autoAssignUnassignedTasks(projectId);
    } catch (err) {
      console.error('[user-invite] auto-assign after invite-accept failed:', err.message);
    }
  }
  return userFields;
}
