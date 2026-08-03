import { registerJob } from '../index.js';
import { reconcileWhatsappWebSessions } from '../../services/whatsappWeb.service.js';

// Keeps auto-reply "always live" — see reconcileWhatsappWebSessions'
// own comment for why this is needed at all. Every 2 minutes, not
// every-message-driven (a websocket push has nothing to push here: the
// microservice going dark is a silent absence, not an event it can emit),
// so a restart anywhere in the chain is caught and self-repaired quickly
// without depending on a human noticing a lead never got a reply.
export function register() {
  registerJob('whatsapp-session-watchdog', '*/2 * * * *', async () => {
    const { checked, restarted } = await reconcileWhatsappWebSessions();
    if (restarted > 0) return `${restarted}/${checked} account(s) restarted`;
  });
}
