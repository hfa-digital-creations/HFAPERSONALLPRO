import { query } from '../../config/db.js';

/**
 * The owner's switches and hard limits for the AI company. Inside these
 * limits every agent acts on its own; anything beyond them is put in the
 * Approval Inbox instead of being done or dropped.
 */
export const DEFAULT_LIMITS = {
  // Schedules (India time)
  ceoDailyTime: '08:30',
  ceoReviewTime: '19:00',
  // Messaging (anti-spam)
  maxMessagesPerClientPerDay: 2,
  leadFollowUpAfterDays: 3,
  callLinkAfterDays: 7,
  invoiceReminderEveryDays: 3,
  // Content
  autoPublish: true,
  maxPostsPerDay: 2,
  // Ads
  adsAutoOptimize: true,
  adsMaxDailyBudget: 2000, // ₹ per ad set — the optimizer never goes above this
  adsMaxChangePct: 20, // max budget change per day
  adsMinSpendToJudge: 300, // ₹ spent before an ad is judged
  // Engineering
  autoFixCode: true,
  maxCodeFixesPerDay: 3,
  // Lead generation
  leadGenEnabled: true,
  leadGenCities: ['Salem', 'Erode', 'Namakkal'],
  leadGenNiches: ['bakery', 'clinic', 'textile shop', 'real estate', 'restaurant'],
  prospectsPerDay: 15, // each prospect costs ~1-2 Tavily searches (free plan: 1,000/month)
  leadGenMinScore: 55, // prospects at/above this become CRM leads
  outreachPerDay: 10,
  leadGenAutoOutreach: false, // false = every first message waits in Approvals
  // The owner's own first-message wording. Placeholders: {business} {category} {city} {company}
  // {observation} (one honest AI-written line about what we noticed). The first message never contains a link.
  // Empty = AI writes it all.
  leadGenMessageTemplate: [
    'Vanakkam! We are {company}, a digital marketing agency here in Salem.',
    '',
    '{observation}',
    '',
    'We help local businesses like {business} get more customers from Instagram, Google and WhatsApp.',
    '',
    'Would you be interested in a free 10-minute chat about it? Just reply here.',
  ].join('\n'),
  // Sales qualification
  qualMinBudget: 8000, // ₹/month a lead must be able to spend to be "hot"
  qualAutoCallLink: true, // suggest the AI sales-call link for hot leads — it waits for the owner's approval, never sent automatically
  qualMaxAttempts: 3, // qualifying questions the AI may send to a quiet lead
  qualLearnings: '', // written by the weekly calibration
  // Marketing
  marketingLearnings: '', // written by the weekly marketing review; the content creator follows them
  // Settings → Automations: keys of automations switched off (everything else is on)
  disabledAutomations: [],
  // Owner
  ownerWhatsapp: '', // CEO brief also goes here on WhatsApp, if set
};

export async function getSettings(organizationId) {
  const { rows } = await query('SELECT * FROM ai_company_settings WHERE organization_id = $1', [organizationId]);
  const row = rows[0];
  return {
    organizationId,
    enabled: row ? row.enabled : true,
    dryRun: row ? row.dry_run : false,
    limits: { ...DEFAULT_LIMITS, ...(row?.limits || {}) },
  };
}

export async function saveSettings(organizationId, { enabled, dryRun, limits }) {
  const current = await getSettings(organizationId);
  const merged = { ...current.limits, ...(limits || {}) };
  await query(
    `INSERT INTO ai_company_settings (organization_id, enabled, dry_run, limits, updated_at) VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (organization_id) DO UPDATE SET enabled = EXCLUDED.enabled, dry_run = EXCLUDED.dry_run, limits = EXCLUDED.limits, updated_at = now()`,
    [organizationId, enabled ?? current.enabled, dryRun ?? current.dryRun, JSON.stringify(merged)]
  );
  return getSettings(organizationId);
}

/** Organizations whose AI company is switched on. */
export async function activeOrganizations() {
  const { rows } = await query(
    `SELECT o.id FROM organizations o LEFT JOIN ai_company_settings s ON s.organization_id = o.id
     WHERE o.status = 'active' AND COALESCE(s.enabled, true)`
  );
  return rows.map((r) => r.id);
}
