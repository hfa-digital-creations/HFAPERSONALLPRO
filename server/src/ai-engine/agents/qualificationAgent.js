// A thin config object, not a new engine — "agent" here means "a named,
// documented configuration of the one AI provider this app already
// calls," exactly as the Phase 54+ plan's Phase 60 scope specifies. The
// actual logic lives where it already did (aiLeadInsights.service.js);
// this file exists so the multi-agent framing the original spec asked
// for is real and inspectable, not just a marketing label.
export const qualificationAgent = {
  key: 'qualification',
  name: 'Qualification Agent',
  description:
    'Scores and prioritizes new leads using AI — lead score, conversion probability, recommended salesperson, follow-up timing, and a drafted first outreach message.',
  implementedIn: 'server/src/services/aiLeadInsights.service.js#generateLeadInsights',
  triggeredBy: [
    'Automatically on every new Meta lead (metaLeads.service.js#ingestLead, real-time only — not manual bulk sync)',
    'Manually via the "AI Insights" button on any client (POST /clients/:id/ai-insights)',
  ],
};
