import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';
import { indexDocument } from './knowledge.service.js';
import { currentOrgId } from '../ai-engine/toolContext.js';

const PLATFORM_TIPS = {
  instagram: 'Reels and carousels perform best; keep hooks under 8 words; best posting window is typically 11am-1pm or 7-9pm IST.',
  facebook: 'Favor short native video and community-style posts; best posting window is typically 1-3pm IST.',
  linkedin: 'Professional tone, lead with a insight or result; best posting window is typically 8-10am IST on weekdays.',
  google: 'This is ad copy, not a social post — focus on a clear offer and a strong call to action within character limits.',
  general: 'Keep it platform-agnostic: clear hook, one core message, one call to action.',
};

function buildPrompt(topic, platform) {
  return `Generate social media content for HFA Digital Creations on the topic: "${topic}", for ${platform}.
${PLATFORM_TIPS[platform] || PLATFORM_TIPS.general}

Respond with ONLY valid JSON, no markdown fences, no commentary, in exactly this shape:
{"hook": "short attention-grabbing opening line", "caption": "2-4 sentence caption", "hashtags": "5-8 relevant hashtags separated by spaces, each starting with #", "suggestedPostingTime": "a specific day/time recommendation"}`;
}

function parseContentResponse(raw) {
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  const jsonText = jsonMatch ? jsonMatch[0] : raw;
  try {
    const parsed = JSON.parse(jsonText);
    return {
      hook: parsed.hook || '',
      caption: parsed.caption || '',
      hashtags: parsed.hashtags || '',
      suggestedPostingTime: parsed.suggestedPostingTime || '',
    };
  } catch {
    // Model didn't return clean JSON — fall back to putting the whole
    // reply in the caption rather than dropping the generation entirely.
    return { hook: '', caption: raw.trim(), hashtags: '', suggestedPostingTime: '' };
  }
}

export async function generateContent({ topic, platform, campaignId, clientId, createdBy, organizationId, scheduledFor, language }) {
  // Called from the Marketing page (organizationId passed) and from the AI
  // assistant's tool (organization comes from the tool context).
  const orgId = organizationId || currentOrgId() || null;
  const provider = getAiProvider();
  const { content: raw } = await provider.chat({
    messages: [{ role: 'user', content: buildPrompt(topic, platform) + (language ? `\nWrite the hook and caption in ${language}.` : '') }],
  });
  const parsed = parseContentResponse(raw);

  const { rows } = await query(
    `INSERT INTO content_items (campaign_id, client_id, platform, topic, hook, caption, hashtags, suggested_posting_time, created_by, organization_id, scheduled_for)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      campaignId || null,
      clientId || null,
      platform,
      topic,
      parsed.hook,
      parsed.caption,
      parsed.hashtags,
      parsed.suggestedPostingTime,
      createdBy,
      orgId,
      scheduledFor || null,
    ]
  );
  const item = rows[0];

  indexDocument({
    title: `${platform} content: ${topic}`,
    kind: 'other',
    contentItemId: item.id,
    clientId: clientId || null,
    createdBy,
    content: `${parsed.hook}\n${parsed.caption}\n${parsed.hashtags}`,
  }).catch((err) => console.error('[knowledge] failed to index content item:', err.message));

  return item;
}

export async function listContent(organizationId = null) {
  const { rows } = await query(
    `SELECT ci.*, to_char(ci.scheduled_for, 'YYYY-MM-DD') AS scheduled_for, c.name AS client_name
     FROM content_items ci
     LEFT JOIN clients c ON c.id = ci.client_id
     WHERE ci.deleted_at IS NULL ${organizationId ? 'AND ci.organization_id = $1' : ''}
     ORDER BY COALESCE(ci.scheduled_for, ci.created_at::date) DESC, ci.created_at DESC`,
    organizationId ? [organizationId] : []
  );
  return rows;
}
