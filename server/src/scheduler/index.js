import cron from 'node-cron';

// The first time-based/recurring job mechanism this app has ever needed
// (every prior "trigger -> action" flow in this codebase, e.g.
// automation.service.js, fires synchronously from a request/webhook, per
// that file's own documented anti-BullMQ/anti-queue stance). This is
// deliberately not the same risk class as the job queue that stance
// rejects: every job handler re-derives "what's due" fresh from the
// database on each tick (see followUpCadence.service.js's WHERE clause)
// rather than dequeuing a pre-committed job list — there's no queue
// depth to lose on a crash, no distributed worker coordination, and a
// missed tick (process was down) is entirely self-healing on the next
// one. One in-process timer inside the single Node process this app
// already runs, not a second execution surface.
const registeredJobs = [];

// Each handler is wrapped in its own try/catch so one job's failure can
// never take down another job or the process — the same "never throws
// past its boundary" shape as notification.service.js's fire-and-forget
// email send.
export function registerJob(name, cronExpression, handler) {
  const task = cron.schedule(
    cronExpression,
    async () => {
      try {
        // Settings → Automations: a switchable job is skipped when it's off everywhere.
        const { JOB_SWITCHES, isOnForAnyOrg } = await import('../services/automationSwitches.service.js');
        if (JOB_SWITCHES[name] && !(await isOnForAnyOrg(JOB_SWITCHES[name]))) return;
        const result = await handler();
        if (result) console.log(`[scheduler] "${name}" ran:`, result);
      } catch (err) {
        console.error(`[scheduler] job "${name}" failed:`, err);
        import('../services/appErrors.service.js')
          .then(({ recordAppError }) => recordAppError({ source: 'job', message: err?.message || String(err), stack: err?.stack, context: { job: name } }))
          .catch(() => {});
      }
    },
    { scheduled: false }
  );
  registeredJobs.push({ name, cronExpression, task });
  return task;
}

// Job files call registerJob() from their own register() export — kept
// as a dynamic import (not a static one at the top of this file) so
// adding a job file's own import chain can never create a circular
// import back through this module, the same lazy-import discipline
// liveVoice.service.js already established for the tool registry.
export async function startScheduler() {
  const { register: registerFollowUpCadence } = await import('./jobs/followUpCadence.job.js');
  registerFollowUpCadence();

  const { register: registerDailyExecutiveReport } = await import('./jobs/dailyExecutiveReport.job.js');
  registerDailyExecutiveReport();

  const { register: registerMetaCampaignSync } = await import('./jobs/metaCampaignSync.job.js');
  registerMetaCampaignSync();

  const { register: registerPurgeExpiredTrash } = await import('./jobs/purgeExpiredTrash.job.js');
  registerPurgeExpiredTrash();

  const { register: registerWhatsappSessionWatchdog } = await import('./jobs/whatsappSessionWatchdog.job.js');
  registerWhatsappSessionWatchdog();

  const { register: registerExpireTrials } = await import('./jobs/expireTrials.job.js');
  registerExpireTrials();

  const { register: registerAutoCheckout } = await import('./jobs/autoCheckout.job.js');
  registerAutoCheckout();

  const { register: registerWorkflowTick } = await import('./jobs/workflowTick.job.js');
  registerWorkflowTick();

  const { register: registerAiCompanyTick } = await import('./jobs/aiCompanyTick.job.js');
  registerAiCompanyTick();

  const { register: registerWhatsappReplySweep } = await import('./jobs/whatsappReplySweep.job.js');
  registerWhatsappReplySweep();

  for (const { name, cronExpression, task } of registeredJobs) {
    task.start();
    console.log(`[scheduler] started "${name}" (${cronExpression})`);
  }
}
