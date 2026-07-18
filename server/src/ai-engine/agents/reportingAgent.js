export const reportingAgent = {
  key: 'reporting',
  name: 'Reporting Agent',
  description: "Sends a daily business digest (Meta Ads leads, campaign spend, salesperson performance) to the owner's personal WhatsApp at a configured time.",
  implementedIn: 'server/src/services/executiveReport.service.js#runDailyExecutiveReport',
  triggeredBy: ['Scheduled every 5 minutes, polling against the configured target time (server/src/scheduler/jobs/dailyExecutiveReport.job.js)'],
};
