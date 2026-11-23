import { query } from '../config/db.js';
import { getOrCreateChatForClient, sendMessage, sendMediaMessage, retryWhatsAppSend } from './whatsappWeb.service.js';

// Resolves which clients a campaign targets — status and tags are ANDed
// (both filters apply if both are set), tags matches ANY of the given
// tags (a client with at least one overlapping tag qualifies). Only
// clients with a phone on file can ever be a real recipient — no phone,
// no WhatsApp send possible.
async function resolveTargetClients({ organizationId, targetStatus, targetTags }) {
  const conditions = ['organization_id = $1', "phone IS NOT NULL AND phone != ''"];
  const params = [organizationId];
  if (targetStatus) {
    params.push(targetStatus);
    conditions.push(`status = $${params.length}`);
  }
  if (targetTags && targetTags.length > 0) {
    params.push(targetTags);
    conditions.push(`tags && $${params.length}`); // array overlap — ANY match
  }
  const { rows } = await query(`SELECT id, name, phone FROM clients WHERE ${conditions.join(' AND ')}`, params);
  return rows;
}

export async function createCampaign({ organizationId, name, messageBody, mediaObjectKey, mediaMimeType, linkUrl, targetStatus, targetTags, createdBy }) {
  const { rows } = await query(
    `INSERT INTO promo_campaigns (organization_id, name, message_body, media_object_key, media_mime_type, link_url, target_status, target_tags, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [organizationId, name, messageBody, mediaObjectKey || null, mediaMimeType || null, linkUrl || null, targetStatus || null, targetTags || [], createdBy || null]
  );
  return rows[0];
}

export async function listCampaigns(organizationId) {
  const { rows } = await query(
    `SELECT c.*,
       (SELECT COUNT(*)::int FROM promo_campaign_recipients r WHERE r.campaign_id = c.id) AS recipient_count,
       (SELECT COUNT(*)::int FROM promo_campaign_recipients r WHERE r.campaign_id = c.id AND r.status = 'sent') AS sent_count,
       (SELECT COUNT(*)::int FROM promo_campaign_recipients r WHERE r.campaign_id = c.id AND r.status = 'failed') AS failed_count
     FROM promo_campaigns c WHERE c.organization_id = $1 ORDER BY c.created_at DESC`,
    [organizationId]
  );
  return rows;
}

export async function getCampaignDetail(campaignId, organizationId) {
  const { rows: campaignRows } = await query('SELECT * FROM promo_campaigns WHERE id = $1 AND organization_id = $2', [campaignId, organizationId]);
  const campaign = campaignRows[0];
  if (!campaign) return null;
  const { rows: recipients } = await query(
    `SELECT r.*, c.name AS client_name, c.phone AS client_phone FROM promo_campaign_recipients r
     JOIN clients c ON c.id = r.client_id WHERE r.campaign_id = $1 ORDER BY r.sent_at DESC NULLS LAST`,
    [campaignId]
  );
  return { campaign, recipients };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Sends synchronously per-recipient (not fire-and-forget in parallel) —
// deliberately throttled with a short delay between sends. Blasting a
// whole segment's worth of messages in a tight loop is exactly the kind
// of automated-bulk-send pattern that raises WhatsApp's ban risk (the
// same concern this app's whatsapp-web.js integration already flagged
// once when scoping automation onto an unofficial channel) — a few
// extra seconds across a real campaign is a trivial cost next to losing
// the connected number entirely.
const SEND_DELAY_MS = 2000;

export async function sendCampaign(campaignId, organizationId) {
  const { rows: campaignRows } = await query('SELECT * FROM promo_campaigns WHERE id = $1 AND organization_id = $2', [campaignId, organizationId]);
  const campaign = campaignRows[0];
  if (!campaign) return { status: 'not_found' };
  if (campaign.status !== 'draft') return { status: 'already_sent' };

  const clients = await resolveTargetClients({
    organizationId,
    targetStatus: campaign.target_status,
    targetTags: campaign.target_tags,
  });
  if (clients.length === 0) return { status: 'no_recipients' };

  await query(`UPDATE promo_campaigns SET status = 'sending' WHERE id = $1`, [campaignId]);
  // Idempotent — ON CONFLICT DO NOTHING means re-sending after a partial
  // failure never double-enrolls a client already recorded for this
  // campaign; the loop below still only actually messages 'pending' rows.
  await query(
    `INSERT INTO promo_campaign_recipients (campaign_id, client_id)
     SELECT $1, id FROM unnest($2::uuid[]) AS id
     ON CONFLICT (campaign_id, client_id) DO NOTHING`,
    [campaignId, clients.map((c) => c.id)]
  );

  const messageBody = campaign.link_url ? `${campaign.message_body}\n\n${campaign.link_url}` : campaign.message_body;
  let sentCount = 0;
  let failedCount = 0;

  for (const targetClient of clients) {
    const { rows: recipientRows } = await query(
      `SELECT id, status FROM promo_campaign_recipients WHERE campaign_id = $1 AND client_id = $2`,
      [campaignId, targetClient.id]
    );
    if (recipientRows[0]?.status !== 'pending') continue; // already sent/failed on a prior partial run

    try {
      const { chat, account } = await getOrCreateChatForClient(targetClient.id);
      const doSend = () =>
        campaign.media_object_key
          ? sendMediaMessage({
              accountId: account.id,
              chatId: chat.id,
              objectKey: campaign.media_object_key,
              filename: campaign.media_object_key.split('/').pop(),
              mimeType: campaign.media_mime_type,
              caption: messageBody,
              senderType: 'ai',
            })
          : sendMessage({ accountId: account.id, chatId: chat.id, body: messageBody, senderType: 'ai' });

      try {
        await doSend();
      } catch (err) {
        retryWhatsAppSend(doSend, { label: `promo campaign ${campaignId} to client ${targetClient.id}` });
        throw err; // still recorded as failed on THIS pass — the background retry updates delivery, not this row's status
      }

      await query(`UPDATE promo_campaign_recipients SET status = 'sent', sent_at = now() WHERE id = $1`, [recipientRows[0].id]);
      sentCount += 1;
    } catch (err) {
      await query(`UPDATE promo_campaign_recipients SET status = 'failed', error = $2 WHERE id = $1`, [recipientRows[0].id, err.message]);
      failedCount += 1;
    }

    await sleep(SEND_DELAY_MS);
  }

  const finalStatus = failedCount > 0 && sentCount === 0 ? 'failed' : 'completed';
  await query(`UPDATE promo_campaigns SET status = $2, sent_at = now() WHERE id = $1`, [campaignId, finalStatus]);

  return { status: finalStatus, sentCount, failedCount, totalRecipients: clients.length };
}
