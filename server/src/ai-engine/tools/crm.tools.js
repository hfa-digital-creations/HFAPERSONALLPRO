import { createDealAction, listPipelineSummary, dealToProposalAction } from '../actionLogic.js';

/** @type {import('./types.js').ToolDefinition[]} */
export const crmTools = [
  {
    name: 'create_deal',
    module: 'crm',
    description: 'Log a new sales deal/opportunity for a client at a given value. Creates the client if needed.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        clientName: { type: 'string', description: 'Name of the client the deal is with' },
        amount: { type: 'number', description: 'Deal value in Indian Rupees, as a plain number (no currency symbol or commas)' },
      },
      required: ['clientName', 'amount'],
    },
    handler: async (args, ctx) => createDealAction(args.clientName, String(args.amount), ctx.userId),
  },
  {
    name: 'list_pipeline_summary',
    module: 'crm',
    description: 'Summarize all open (not won/lost) deals in the sales pipeline, with total and weighted forecast value.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => listPipelineSummary(),
  },
  {
    name: 'convert_deal_to_proposal',
    module: 'crm',
    description: 'Generate a proposal (PDF + DOCX) from an existing deal, matched by title.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        dealTitle: { type: 'string', description: 'Title (or partial title) of the deal to convert' },
      },
      required: ['dealTitle'],
    },
    handler: async (args, ctx) => dealToProposalAction(args.dealTitle, ctx.userId),
  },
];
