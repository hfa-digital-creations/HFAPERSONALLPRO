import { query } from '../../config/db.js';

const SEARCHERS = {
  client: async (q) =>
    (
      await query(`SELECT id, name, status FROM clients WHERE name ILIKE $1 ORDER BY created_at DESC LIMIT 5`, [
        `%${q}%`,
      ])
    ).rows.map((r) => ({ type: 'client', id: r.id, label: r.name, detail: r.status })),
  project: async (q) =>
    (
      await query(`SELECT id, name, status FROM projects WHERE name ILIKE $1 ORDER BY created_at DESC LIMIT 5`, [
        `%${q}%`,
      ])
    ).rows.map((r) => ({ type: 'project', id: r.id, label: r.name, detail: r.status })),
  deal: async (q) =>
    (
      await query(`SELECT id, title, value FROM deals WHERE title ILIKE $1 ORDER BY created_at DESC LIMIT 5`, [
        `%${q}%`,
      ])
    ).rows.map((r) => ({ type: 'deal', id: r.id, label: r.title, detail: `₹${Number(r.value).toLocaleString('en-IN')}` })),
  invoice: async (q) =>
    (
      await query(
        `SELECT i.id, i.invoice_number, i.total_amount FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id
         WHERE i.invoice_number ILIKE $1 OR c.name ILIKE $1
         ORDER BY i.created_at DESC LIMIT 5`,
        [`%${q}%`]
      )
    ).rows.map((r) => ({
      type: 'invoice',
      id: r.id,
      label: r.invoice_number,
      detail: `₹${Number(r.total_amount).toLocaleString('en-IN')}`,
    })),
};

/** @type {import('./types.js').ToolDefinition[]} */
export const searchTools = [
  {
    name: 'search_records',
    module: 'search',
    description:
      'Search for a specific client, project, deal, or invoice by name/number when it needs to be disambiguated before another action can run. Do not use this for open-ended browsing — use the relevant list/summary tool instead.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Name or number to search for' },
        type: {
          type: 'string',
          enum: ['client', 'project', 'deal', 'invoice', 'any'],
          description: 'Restrict the search to one record type, or "any" to search all of them',
        },
      },
      required: ['query'],
    },
    handler: async (args) => {
      const types = !args.type || args.type === 'any' ? Object.keys(SEARCHERS) : [args.type];
      const results = (await Promise.all(types.map((t) => SEARCHERS[t](args.query)))).flat();

      if (results.length === 0) {
        return { content: `No matches for "${args.query}".` };
      }
      const lines = results.map((r) => `- [${r.type}] ${r.label}${r.detail ? ` — ${r.detail}` : ''}`).join('\n');
      return { content: `Found ${results.length} match(es):\n${lines}`, meta: { kind: 'search_results', results } };
    },
  },
];
