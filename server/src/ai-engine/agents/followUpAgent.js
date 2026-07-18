export const followUpAgent = {
  key: 'followup',
  name: 'Follow-Up Agent',
  description:
    'Sends escalating reminders (4 stages, 24/48/72/96h) to leads who go quiet after a WhatsApp message, stopping on reply, conversion, loss, opt-out, or human takeover.',
  implementedIn: 'server/src/services/followUpCadence.service.js#runDueFollowUps',
  triggeredBy: ['Scheduled every 5 minutes (server/src/scheduler/jobs/followUpCadence.job.js)'],
};
