import { query } from '../../config/db.js';

// A deliberately small, separate tool list — NOT merged into
// ai-engine/tools/index.js's ALL_TOOLS, and NOT named *.tools.js like the
// CEO-chat/voice registry, so it's obvious at a glance this isn't exposed
// to the main app's chat/voice orchestrator. The WhatsApp conversation
// agent talks to an external, unauthenticated lead — handing it the full
// CRM/Finance/HR tool registry (including destructive ones like
// delete_task) is a materially bigger risk surface than this phase's
// scope asks for. Read-only lookups only, ctx is {clientId}, not
// {userId} — there is no authenticated internal user in this flow.
export const whatsappTools = [
  {
    name: 'get_client_context',
    description:
      "Look up this lead's CRM record — status, source campaign, company, and recent activity notes — to answer questions with real context instead of guessing.",
    parameters: { type: 'object', properties: {} },
    handler: async (_args, ctx) => {
      const { rows } = await query(
        `SELECT c.name, c.company, c.status, c.source, c.notes,
                (SELECT string_agg(content, ' | ' ORDER BY created_at DESC) FROM (
                   SELECT content, created_at FROM client_activities WHERE client_id = c.id ORDER BY created_at DESC LIMIT 3
                 ) recent) AS recent_activity
         FROM clients c WHERE c.id = $1`,
        [ctx.clientId]
      );
      const client = rows[0];
      if (!client) return { content: 'No CRM record found for this contact.' };
      return {
        content: `Name: ${client.name || 'unknown'}. Company: ${client.company || 'unknown'}. Status: ${client.status}. Source: ${client.source || 'unknown'}.${client.recent_activity ? ` Recent activity: ${client.recent_activity}.` : ''}`,
      };
    },
  },
];

export function getWhatsAppToolHandler(name) {
  return whatsappTools.find((t) => t.name === name) || null;
}

// Same Ollama/OpenAI-shaped {type:'function', function:{...}} wrapper
// ai-engine/tools/index.js#getToolDefinitionsForProvider() produces —
// gemini.provider.js already knows how to translate this shape, no
// second translation layer needed for this smaller, separate list.
export function getWhatsAppToolDefinitions() {
  return whatsappTools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}
