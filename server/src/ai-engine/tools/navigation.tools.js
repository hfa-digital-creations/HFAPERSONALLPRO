// Mirrors client/src/components/layout/Sidebar.tsx's NAV_ITEMS — kept as an
// explicit whitelist rather than trusting the LLM's `path` string verbatim,
// so it can't hand the client a route that doesn't exist.
const KNOWN_ROUTES = {
  dashboard: { path: '/', label: 'Dashboard' },
  crm: { path: '/crm', label: 'CRM' },
  support: { path: '/support', label: 'Support' },
  projects: { path: '/projects', label: 'Projects' },
  finance: { path: '/finance', label: 'Finance' },
  hr: { path: '/hr', label: 'HR' },
  marketing: { path: '/marketing', label: 'Marketing' },
  research: { path: '/research', label: 'Research' },
  website: { path: '/website', label: 'Website' },
  analytics: { path: '/analytics', label: 'Analytics' },
  knowledge: { path: '/knowledge', label: 'Knowledge' },
  documents: { path: '/documents', label: 'Documents' },
  automation: { path: '/automation', label: 'Automation' },
  settings: { path: '/settings', label: 'Settings' },
};

/** @type {import('./types.js').ToolDefinition[]} */
export const navigationTools = [
  {
    name: 'navigate_to',
    module: 'navigation',
    description:
      'Open a page/module in the app for the user. Use this whenever the user asks to "open", "show", or "go to" a section of the app rather than asking a data question.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        page: {
          type: 'string',
          enum: Object.keys(KNOWN_ROUTES),
          description: 'Which module/page to open',
        },
      },
      required: ['page'],
    },
    handler: async (args) => {
      const target = KNOWN_ROUTES[args.page];
      if (!target) {
        return { content: `I don't have a page called "${args.page}" to open.` };
      }
      return { content: `Opening ${target.label}.`, meta: { navigate: target.path } };
    },
  },
];
