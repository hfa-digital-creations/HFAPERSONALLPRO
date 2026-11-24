// Mirrors the client's pages and their tabs — kept as an explicit whitelist
// rather than trusting the LLM's path string verbatim, so it can't hand the
// client a route or tab that doesn't exist. Tabs are URL-driven on the
// client (?tab=…, and ?sub=… for CRM → Meta Ads sub-tabs), so opening one
// works even when that page is already open.
const KNOWN_ROUTES = {
  dashboard: { path: '/', label: 'Dashboard' },
  crm: {
    path: '/crm',
    label: 'CRM',
    tabs: {
      ai: 'AI CRM Manager',
      contacts: 'Contacts',
      deals: 'Deals',
      meta: 'Meta Ads',
      'whatsapp-web': 'WhatsApp',
      'conversion-engine': 'Conversion Engine',
      campaigns: 'Campaigns',
    },
    subTabs: { meta: { overview: 'Overview', manage: 'Campaign Manager', analytics: 'Campaigns', routing: 'Routing', reports: 'Reports' } },
  },
  // Shortcuts for the most-asked deep sections, so the model doesn't have to compose tab + sub-tab.
  meta_ads: { path: '/crm?tab=meta', label: 'CRM → Meta Ads' },
  meta_campaign_manager: { path: '/crm?tab=meta&sub=manage', label: 'CRM → Meta Ads → Campaign Manager (create/edit campaigns, budgets, billing)' },
  whatsapp: { path: '/crm?tab=whatsapp-web', label: 'CRM → WhatsApp' },
  sales_caller: { path: '/sales-caller', label: 'Sales Caller', tabs: { calls: 'Calls', records: 'Call records' } },
  ai_company: {
    path: '/ai-company',
    label: 'AI Company (AI CEO and AI employees)',
    tabs: { overview: 'Overview', tasks: 'Tasks', approvals: 'Approvals', leadgen: 'Lead Gen (prospects)', qualification: 'Lead qualification (hot/warm/cold)', briefs: 'CEO briefs', content: 'Content', video: 'Video studio', settings: 'Settings' },
  },
  support: { path: '/support', label: 'Support' },
  projects: { path: '/projects', label: 'Projects' },
  finance: { path: '/finance', label: 'Finance' },
  hr: {
    path: '/hr',
    label: 'HR',
    tabs: {
      dashboard: 'Dashboard',
      employees: 'Employees',
      orgchart: 'Org Chart',
      attendance: 'Attendance',
      leaves: 'Leaves',
      leavecalendar: 'Leave Calendar',
      payroll: 'Payroll',
      recruitment: 'Recruitment',
      assets: 'Assets',
      helpdesk: 'Help Desk',
    },
  },
  growth_hub: { path: '/growth', label: 'Growth Hub (Marketing, Research, Analytics, Knowledge)' },
  marketing: { path: '/growth?section=marketing', label: 'Growth Hub → Marketing', tabs: { ai: 'AI Marketing Manager', strategy: 'Strategy Lab', tools: 'AI Tools', calendar: 'Calendar', content: 'Content' } },
  research: { path: '/growth?section=research', label: 'Growth Hub → Research', tabs: { studio: 'Research Studio', quick: 'Quick research & SEO audit' } },
  website: { path: '/website', label: 'Website' },
  analytics: { path: '/growth?section=analytics', label: 'Growth Hub → Analytics' },
  knowledge: { path: '/growth?section=knowledge', label: 'Growth Hub → Knowledge', tabs: { search: 'Search', manage: 'Manage' } },
  documents: { path: '/documents', label: 'Documents', tabs: { proposals: 'Proposals / quotations', invoices: 'Invoices' } },
  automation: { path: '/automation', label: 'Automation', tabs: { ai: 'AI Automation Engineer', workflows: 'Workflows', runs: 'Run history' } },
  settings: { path: '/settings', label: 'Settings' },
  trash: { path: '/trash', label: 'Trash' },
  super_admin: { path: '/super-admin', label: 'Super Admin', tabs: { organizations: 'Organizations', billing: 'Billing', revenue: 'Revenue' } },
};

const TAB_GUIDE = Object.entries(KNOWN_ROUTES)
  .filter(([, r]) => r.tabs)
  .map(([page, r]) => {
    const subs = r.subTabs ? Object.entries(r.subTabs).map(([t, s]) => ` (${t} sub-tabs: ${Object.keys(s).join(', ')})`).join('') : '';
    return `${page}: ${Object.entries(r.tabs).map(([k, l]) => `${k}=${l}`).join(', ')}${subs}`;
  })
  .join('; ');

/** @type {import('./types.js').ToolDefinition[]} */
export const navigationTools = [
  {
    name: 'navigate_to',
    module: 'navigation',
    description: `Open a page — and, when the user names one, a specific tab or sub-tab on it — for the user. Use whenever they say "open", "show", "go to", "switch to" a section or tab (e.g. "CRM-ல WhatsApp tab-க்கு போ" → page crm, tab whatsapp-web; "Meta campaign manager" → page crm, tab meta, subTab manage; "HR payroll" → page hr, tab payroll). Always pass the tab when they mention one. Tabs per page: ${TAB_GUIDE}.`,
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        page: { type: 'string', enum: Object.keys(KNOWN_ROUTES), description: 'Which page to open' },
        tab: { type: 'string', description: 'Tab key on that page (see the list), if the user named one' },
        subTab: { type: 'string', description: 'Sub-tab key inside that tab (only CRM → Meta Ads has these)' },
      },
      required: ['page'],
    },
    handler: async (args) => {
      const target = KNOWN_ROUTES[args.page];
      if (!target) return { content: `I don't have a page called "${args.page}" to open.` };
      const params = new URLSearchParams();
      let label = target.label;
      if (args.tab) {
        if (!target.tabs?.[args.tab]) {
          return { content: `${target.label} has no "${args.tab}" tab. Available: ${Object.values(target.tabs || {}).join(', ') || 'none'}.` };
        }
        params.set('tab', args.tab);
        label += ` → ${target.tabs[args.tab]}`;
        const subs = target.subTabs?.[args.tab];
        if (args.subTab) {
          if (!subs?.[args.subTab]) return { content: `That tab has no "${args.subTab}" section. Available: ${Object.values(subs || {}).join(', ') || 'none'}.` };
          params.set('sub', args.subTab);
          label += ` → ${subs[args.subTab]}`;
        }
      }
      const qs = params.toString();
      const sep = target.path.includes('?') ? '&' : '?';
      return { content: `Opened ${label}.`, meta: { navigate: `${target.path}${qs ? `${sep}${qs}` : ''}` } };
    },
  },
];
