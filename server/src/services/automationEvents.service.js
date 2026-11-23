import { query } from '../config/db.js';
import { env } from '../config/env.js';

// The one shared place a business event becomes an n8n trigger — same
// "one shared place, fire-and-forget, never block the caller" principle
// as notification.service.js#notifyUser. Every call is logged locally to
// automation_event_log regardless of whether n8n itself receives it
// (delivered=false + the real error text if the POST fails), so a
// misconfigured or unreachable n8n never becomes a silent gap the way
// the missing webhook subscription did earlier this session for
// WhatsApp — the failure is visible in this app's own data, not only
// discoverable by going looking for it.
//
// One fixed, stable webhook URL for every event type (not a per-event
// mapping table) — matches how Stripe/GitHub webhooks work: a workflow's
// own Webhook trigger node receives everything and routes internally by
// the `eventType` field using an IF/Switch node. A per-event-type
// routing table + Automation Settings UI is real, deliberately deferred
// scope, not an oversight.
export async function fireAutomationEvent(eventType, data) {
  const { rows } = await query(
    `INSERT INTO automation_event_log (event_type, payload) VALUES ($1, $2) RETURNING id`,
    [eventType, JSON.stringify(data)]
  );
  const logId = rows[0].id;

  // Native workflows (Automation menu) run off the same event stream.
  import('./workflowEngine.service.js')
    .then(({ handleWorkflowEvent }) => handleWorkflowEvent(eventType, data))
    .catch((err) => console.error(`[workflow] event ${eventType} failed:`, err.message));

  // Deliberately not awaited by callers — this function itself awaits
  // the DB insert above (so the event is never lost even if nothing
  // downstream ever sees it) but the network call to n8n runs
  // fire-and-forget from here, exactly like maybeEmailUser above.
  deliverEvent(logId, eventType, data).catch((err) => {
    console.error(`[automation-events] delivery failed for ${eventType}:`, err.message);
  });
}

async function deliverEvent(logId, eventType, data) {
  if (!env.n8n.eventsWebhookUrl) {
    await query(`UPDATE automation_event_log SET error = $2 WHERE id = $1`, [
      logId,
      'N8N_EVENTS_WEBHOOK_URL not configured',
    ]);
    return;
  }

  try {
    const res = await fetch(env.n8n.eventsWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType, occurredAt: new Date().toISOString(), data }),
    });
    if (!res.ok) {
      await query(`UPDATE automation_event_log SET error = $2 WHERE id = $1`, [
        logId,
        `n8n responded ${res.status}`,
      ]);
      return;
    }
    await query(`UPDATE automation_event_log SET delivered = true WHERE id = $1`, [logId]);
  } catch (err) {
    await query(`UPDATE automation_event_log SET error = $2 WHERE id = $1`, [logId, err.message]);
  }
}
