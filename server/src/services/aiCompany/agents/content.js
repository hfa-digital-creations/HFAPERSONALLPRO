import crypto from 'node:crypto';
import { query } from '../../../config/db.js';
import { ai, qaCheck, orgName } from '../helpers.js';

/**
 * AI Content Creator + QA: for each of the agency's posts due today, writes
 * the caption, designs the poster, has QA check it, then publishes it to
 * Instagram (if auto-publish is on). Client posts are prepared the same way
 * but kept for the owner, since we post to the agency's own account.
 */

async function dueItems(orgId, max) {
  const { rows } = await query(
    `SELECT * FROM content_items
     WHERE organization_id = $1 AND deleted_at IS NULL AND status <> 'posted' AND scheduled_for <= current_date
       AND scheduled_for >= current_date - 3 AND platform IN ('instagram', 'facebook', 'general')
     ORDER BY client_id NULLS FIRST, scheduled_for, created_at LIMIT $2`,
    [orgId, max]
  );
  return rows;
}

async function writePost(item, company, brandKit, learnings = '') {
  return ai(
    `You are the content creator at ${company}, a digital marketing agency in Salem, Tamil Nadu.
Create an Instagram post. Topic: ${item.topic}. Hook / first line: ${item.hook || '(write one)'}. Format: ${item.format || 'post'}. Notes: ${item.caption || ''}
${brandKit ? `BRAND: ${JSON.stringify(brandKit)}` : 'Brand: HFA Digital Creations — bold, friendly, local, purple #8206bc.'}
${learnings ? `WHAT WORKS ON OUR ACCOUNT (from real results — follow it): ${learnings}
` : ''}Rules: Tanglish + simple English; useful and honest; no fake offers, discounts, numbers or guarantees; a soft call to action to message us on WhatsApp.
Return ONLY JSON: {"caption": "the full caption, 3-8 lines, with emojis used sparingly", "hashtags": "8-12 relevant hashtags incl. #Salem", "poster": {"layout": "bold|split|offer", "headline": "max 7 words", "subline": "max 14 words", "bullets": ["up to 3 short points"], "cta": "2-4 words", "badge": "optional, max 3 words, never a fake price or discount"}}`,
    { json: true }
  );
}

async function publishToday(_input, ctx) {
  const { organizationId, limits, dryRun } = ctx;
  const items = await dueItems(organizationId, limits.maxPostsPerDay);
  if (!items.length) return { summary: 'No posts due today.', skipped: true };
  const company = await orgName(organizationId);
  const { renderPoster } = await import('../../posterRenderer.service.js');
  const { uploadBuffer } = await import('../../storage.service.js');
  const results = [];

  for (const item of items) {
    let brandKit = null;
    if (item.client_id) brandKit = (await query('SELECT brand_kit FROM clients WHERE id = $1', [item.client_id])).rows[0]?.brand_kit || null;
    const post = await writePost(item, company, brandKit, item.client_id ? '' : limits.marketingLearnings);
    let caption = String(post.caption || '').trim();
    const hashtags = String(post.hashtags || '').trim();

    const qa = await qaCheck(`${post.poster?.headline || ''}\n${post.poster?.subline || ''}\n\n${caption}\n${hashtags}`, { brandKit, purpose: 'Instagram post' });
    if (!qa.pass && qa.fixed) caption = qa.fixed.replace(hashtags, '').trim();
    const qaOk = qa.pass || !!qa.fixed;

    let mediaKey = item.media_key;
    if (!mediaKey) {
      const png = await renderPoster({ ...post.poster, footer: company }, { brandName: company, brandColor: brandKit?.colors?.find((c) => /^#/.test(c)) });
      mediaKey = `ai-company/posts/${item.id}-${crypto.randomUUID().slice(0, 8)}.png`;
      await uploadBuffer(mediaKey, png, 'image/png');
    }
    await query(`UPDATE content_items SET caption = $2, hashtags = $3, media_key = $4, qa = $5 WHERE id = $1`, [
      item.id,
      caption,
      hashtags,
      mediaKey,
      JSON.stringify({ ...qa, checkedAt: new Date().toISOString() }),
    ]);

    const r = { id: item.id, topic: item.topic, qa: qaOk ? 'passed' : `blocked: ${qa.issues.join('; ')}`, mediaKey };
    if (!qaOk) r.status = 'held for review (QA failed)';
    else if (item.client_id) r.status = 'ready — client posts are not auto-posted to the agency account';
    else if (!limits.autoPublish) r.status = 'ready — auto-publish is off';
    else if (dryRun) r.status = 'dry run — not published';
    else {
      const { publishToInstagram } = await import('../../instagramPublish.service.js');
      const pub = await publishToInstagram({ mediaKey, caption: `${caption}\n\n${hashtags}`, isVideo: /\.mp4$/i.test(mediaKey) });
      await query(`UPDATE content_items SET status = 'posted', published_at = now(), publish_result = $2 WHERE id = $1`, [item.id, JSON.stringify(pub)]);
      r.status = 'published';
      r.permalink = pub.permalink;
    }
    if (r.status !== 'published' && !dryRun) await query(`UPDATE content_items SET status = 'scheduled' WHERE id = $1 AND status = 'draft'`, [item.id]);
    results.push(r);
  }
  const published = results.filter((r) => r.status === 'published').length;
  return { summary: `${results.length} post(s) prepared, ${published} published to Instagram.`, output: { results } };
}

export const content = {
  name: 'AI Content Creator & QA',
  role: 'Writes captions, designs posters, checks quality, publishes to Instagram',
  tasks: { publish_today: publishToday },
};
