import { query } from '../../../config/db.js';
import { env } from '../../../config/env.js';
import { ai, orgName, notifyOwners, whatsappOwner } from '../helpers.js';
import { createTask } from '../runtime.js';

/**
 * AI Marketing Manager — closes the loop on the marketing the other agents
 * do (strategist plans, content creator posts, ads manager runs ads, video
 * editor makes reels):
 *  - marketing_review (Mondays / on demand): reads real Instagram results
 *    (likes, comments per post) + content output + Meta ad results, works out
 *    what works, and saves the lessons that the content creator then follows.
 *  - plan_client_content (monthly): every active client without upcoming
 *    content gets a strategist task to plan the next 30 days.
 */

/** Recent posts on the connected Instagram account, with engagement. */
export async function instagramPerformance(limit = 25) {
  const { instagramTarget } = await import('../../instagramPublish.service.js');
  const t = await instagramTarget();
  if (!t) return null;
  const url = `https://graph.facebook.com/${env.meta.graphApiVersion}/${t.igId}/media?fields=id,caption,like_count,comments_count,timestamp,permalink,media_type&limit=${limit}&access_token=${encodeURIComponent(t.token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const d = await res.json();
  if (!res.ok || d.error) throw new Error(d.error?.message || `Instagram ${res.status}`);
  return {
    account: t.pageName,
    posts: (d.data || []).map((m) => ({
      id: m.id,
      date: m.timestamp?.slice(0, 10),
      type: m.media_type === 'VIDEO' ? 'reel/video' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : 'image',
      likes: m.like_count ?? 0,
      comments: m.comments_count ?? 0,
      engagement: (m.like_count ?? 0) + 3 * (m.comments_count ?? 0),
      caption: String(m.caption || '').replace(/\s+/g, ' ').slice(0, 140),
      permalink: m.permalink,
    })),
  };
}

function summarise(posts) {
  if (!posts.length) return null;
  const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, p) => a + p.engagement, 0) / arr.length) : 0);
  const byType = {};
  for (const p of posts) (byType[p.type] ||= []).push(p);
  const last30 = posts.filter((p) => new Date(p.date) > new Date(Date.now() - 30 * 86400e3));
  return {
    posts: posts.length,
    postsLast30Days: last30.length,
    avgEngagement: avg(posts),
    byType: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, { posts: v.length, avgEngagement: avg(v) }])),
    best: [...posts].sort((a, b) => b.engagement - a.engagement).slice(0, 3),
    worst: [...posts].sort((a, b) => a.engagement - b.engagement).slice(0, 3),
  };
}

async function marketingReview(_input, ctx) {
  const { organizationId, dryRun } = ctx;
  let ig = null;
  let igError = null;
  try {
    ig = await instagramPerformance(25);
  } catch (err) {
    igError = err.message;
  }
  const stats = ig ? summarise(ig.posts) : null;
  const { rows: pipeline } = await query(
    `SELECT count(*) FILTER (WHERE status = 'posted' AND published_at > now() - interval '7 days')::int AS posted_7d,
            count(*) FILTER (WHERE status <> 'posted' AND scheduled_for BETWEEN current_date AND current_date + 14)::int AS upcoming_14d,
            count(*) FILTER (WHERE status <> 'posted' AND scheduled_for < current_date AND scheduled_for > current_date - 14)::int AS missed_14d,
            count(*) FILTER (WHERE (qa->>'pass')::boolean IS FALSE)::int AS qa_flagged
     FROM content_items WHERE organization_id = $1 AND deleted_at IS NULL AND client_id IS NULL`,
    [organizationId]
  );
  const { rows: ads } = await query(`SELECT count(*) FILTER (WHERE status = 'ACTIVE')::int AS active FROM meta_campaigns`);
  const company = await orgName(organizationId);

  const out = await ai(
    `You are the marketing manager of ${company}, a digital marketing agency in Salem, Tamil Nadu, reviewing the agency's OWN marketing. Use ONLY these real numbers; never invent results.
INSTAGRAM (${ig ? ig.account : 'not connected'}): ${stats ? JSON.stringify(stats) : igError || 'no data'}
CONTENT PIPELINE: ${JSON.stringify(pipeline[0])}
META ADS: ${JSON.stringify(ads[0])}
${ctx.limits.marketingLearnings ? `PREVIOUS LESSONS: ${ctx.limits.marketingLearnings}` : ''}
Return ONLY JSON:
{"report": "plain-text weekly marketing review for the owner, 6-10 short lines: what was posted, what performed best and worst (with numbers), consistency, ads, and the plan for next week",
 "lessons": ["3-6 specific, actionable rules for the content creator based on the evidence, e.g. 'Reels get ~10x the engagement of single images — make 2 of every 3 posts reels'"],
 "actions": ["up to 3 things to do this week"]}`,
    { json: true }
  );
  const lessons = (Array.isArray(out.lessons) ? out.lessons : []).slice(0, 6);
  if (!dryRun) {
    const { saveSettings } = await import('../settings.js');
    if (lessons.length) await saveSettings(organizationId, { limits: { marketingLearnings: lessons.join(' | ').slice(0, 1500) } });
    await query(
      `INSERT INTO ceo_briefs (organization_id, kind, brief, state, tasks_created) VALUES ($1, 'weekly', $2, $3, 0)`,
      [organizationId, `Marketing review\n\n${out.report}\n\nThis week:\n${(out.actions || []).map((a) => `• ${a}`).join('\n')}`, JSON.stringify({ marketing: { stats, pipeline: pipeline[0] } })]
    );
    await notifyOwners(organizationId, 'Weekly marketing review', out.report, '/marketing');
    await whatsappOwner(ctx, `*Weekly marketing review*\n\n${out.report}`).catch(() => {});
  }
  return {
    summary: `${dryRun ? 'Dry run: ' : ''}Reviewed ${stats ? `${stats.posts} Instagram posts (avg engagement ${stats.avgEngagement})` : 'marketing (Instagram not readable)'}; ${lessons.length} lesson(s) saved for the content creator.`,
    output: { report: out.report, lessons, actions: out.actions, stats, pipeline: pipeline[0] },
  };
}

async function planClientContent(_input, ctx) {
  const { rows } = await query(
    `SELECT c.id, c.name FROM clients c
     WHERE c.organization_id = $1 AND c.deleted_at IS NULL AND c.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM content_items ci WHERE ci.client_id = c.id AND ci.deleted_at IS NULL AND ci.scheduled_for >= current_date + 7)
       AND NOT EXISTS (SELECT 1 FROM agent_tasks t WHERE t.client_id = c.id AND t.type = 'client_strategy' AND t.created_at > now() - interval '25 days')
     LIMIT 10`,
    [ctx.organizationId]
  );
  if (!rows.length) return { summary: 'Every active client has upcoming content planned.', skipped: true };
  if (!ctx.dryRun)
    for (const c of rows)
      await createTask({ organizationId: ctx.organizationId, agent: 'strategist', type: 'client_strategy', title: `Plan next month's content for ${c.name}`, clientId: c.id, input: { clientId: c.id }, createdBy: 'marketing', priority: 3 });
  return { summary: `${ctx.dryRun ? 'Dry run: would plan' : 'Asked the strategist to plan'} next month's content for ${rows.length} client(s): ${rows.map((c) => c.name).join(', ')}.`, output: { clients: rows } };
}

export const marketing = {
  name: 'AI Marketing Manager',
  role: 'Measures real Instagram & ads results, learns what works, keeps every client’s content planned',
  tasks: { marketing_review: marketingReview, plan_client_content: planClientContent },
};

/** Live view for the Marketing page. */
export async function marketingOverview(orgId, limits) {
  let ig = null;
  let igError = null;
  try {
    ig = await instagramPerformance(12);
  } catch (err) {
    igError = err.message;
  }
  const [{ rows: upcoming }, { rows: lastReview }] = await Promise.all([
    query(
      `SELECT id, topic, platform, format, status, scheduled_for, media_key, client_id FROM content_items
       WHERE organization_id = $1 AND deleted_at IS NULL AND status <> 'posted' AND scheduled_for >= current_date ORDER BY scheduled_for LIMIT 8`,
      [orgId]
    ),
    query(`SELECT brief, created_at FROM ceo_briefs WHERE organization_id = $1 AND brief LIKE 'Marketing review%' ORDER BY created_at DESC LIMIT 1`, [orgId]),
  ]);
  return {
    instagram: ig ? { account: ig.account, posts: ig.posts, stats: summarise(ig.posts) } : { error: igError || 'Instagram not connected' },
    upcoming,
    lessons: String(limits.marketingLearnings || '').split(' | ').filter(Boolean),
    lastReview: lastReview[0] || null,
  };
}
