import { createQuotation, listPendingInvoices, convertQuotationToInvoiceAction } from '../actionLogic.js';

/** @type {import('./types.js').ToolDefinition[]} */
export const financeTools = [
  {
    name: 'create_quotation',
    module: 'finance',
    description:
      'Create a draft quotation/proposal (PDF + DOCX) for a client with placeholder line items. Creates the client if needed.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        clientName: { type: 'string', description: 'Name of the client to quote' },
      },
      required: ['clientName'],
    },
    handler: async (args, ctx) => createQuotation(args.clientName, ctx.userId),
  },
  {
    name: 'list_pending_invoices',
    module: 'finance',
    description: 'Report the count and total value of unpaid/overdue invoices.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => listPendingInvoices(),
  },
  {
    name: 'convert_quotation_to_invoice',
    module: 'finance',
    description: "Convert a client's pending (draft or sent) quotation into a real invoice.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        clientName: { type: 'string', description: 'Name of the client whose quotation should be converted' },
      },
      required: ['clientName'],
    },
    handler: async (args, ctx) => convertQuotationToInvoiceAction(args.clientName, ctx.userId),
  },
];
