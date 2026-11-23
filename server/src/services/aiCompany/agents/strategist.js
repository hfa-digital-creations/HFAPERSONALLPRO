import { query } from '../../../config/db.js';
import { ownerUserId, orgName } from '../helpers.js';

/**
 * AI Strategist: builds marketing plans (with live trend research) for new
 * clients, and keeps the agency's own content calendar full.
 */

async function waitForPlan(planId, orgId, minutes = 6) {
  const { getPlan } = await import('../../marketingLab.service.js');
  const until = Date.now() + minutes * 60e3;
  for (;;) {
    const p = await getPlan(planId, orgId);
    if (p?.status === 'ready' || p?.status === 'failed') return p;
    if (Date.now() > until) throw new Error('The marketing plan is taking too long.');
    await new Promise((r) => setTimeout(r, 5000));
  }
}

const tomorrowIst = () => new Date(Date.now() + 5.5 * 3600e3 + 86400e3).toISOString().slice(0, 10);

async function clientStrategy(input, ctx) {
  const { rows } = await query(`SELECT * FROM clients WHERE id = $1 AND organization_id = $2`, [input.clientId, ctx.organizationId]);
  const c = rows[0];
  if (!c) return { summary: 'Client not found.', skipped: true };
  const inputs = {
    business: c.company || c.name,
    industry: c.brand_kit?.businessSummary || c.requirement_details || '',
    location: c.city || 'Salem, Tamil Nadu',
    offering: c.ai_services_interested || c.requirement_details || '',
    budget: c.budget || '',
    audience: c.brand_kit?.audience || '',
    contentLanguage: c.brand_kit?.languages || 'Tamil + English mix',
  };
  if (ctx.dryRun) return { summary: `Dry run: would build a 30-day plan for ${c.name}.`, output: { inputs } };
  const { createPlan } = await import('../../marketingLab.service.js');
  const plan = await createPlan({ organizationId: ctx.organizationId, userId: await ownerUserId(ctx.organizationId), inputs });
  const ready = await waitForPlan(plan.id, ctx.organizationId);
  if (ready.status !== 'ready') throw new Error(`Plan failed: ${ready.error || 'unknown'}`);
  await query(`UPDATE marketing_plans SET client_id = $2 WHERE id = $1`, [plan.id, c.id]).catch(() => {});
  return { summary: `Built the marketing plan for ${c.name} (${(ready.calendar || []).length} content ideas).`, output: { planId: plan.id } };
}

async function agencyContentPlan(_input, ctx) {
  const name = await orgName(ctx.organizationId);
  const inputs = {
    business: name,
    industry: 'Digital marketing agency (social media management, ads, video shoots, branding)',
    location: 'Salem, Tamil Nadu',
    offering: 'Social media handling, Meta ads, reels and shoots, branding and websites for local businesses',
    goal: 'Get more local business owners to enquire on WhatsApp',
    channels: ['instagram', 'facebook'],
    contentLanguage: 'Tamil + English mix',
  };
  if (ctx.dryRun) return { summary: 'Dry run: would plan the agency’s next 30 days of posts.', output: { inputs } };
  const userId = await ownerUserId(ctx.organizationId);
  const { createPlan, addCalendarToContent } = await import('../../marketingLab.service.js');
  const plan = await createPlan({ organizationId: ctx.organizationId, userId, inputs });
  const ready = await waitForPlan(plan.id, ctx.organizationId);
  if (ready.status !== 'ready') throw new Error(`Plan failed: ${ready.error || 'unknown'}`);
  // Only the instagram/facebook items are auto-published; that's what the plan asked for.
  const added = await addCalendarToContent(ready, { startDate: tomorrowIst(), userId });
  return { summary: `Planned the next 30 days: ${added?.added ?? added} posts added to the content calendar.`, output: { planId: plan.id } };
}

export const strategist = {
  name: 'AI Strategist',
  role: 'Researches trends and builds marketing plans and content calendars',
  tasks: { client_strategy: clientStrategy, agency_content_plan: agencyContentPlan },
};
