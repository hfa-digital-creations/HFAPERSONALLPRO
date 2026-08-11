// Canonical feature keys a super admin can toggle per user — kept in sync
// with the sidebar's top-level modules (client/src/components/layout/Sidebar.tsx).
// Dashboard and Settings are intentionally excluded: every logged-in user
// needs a landing page and a way to manage their own account.
export const FEATURE_KEYS = [
  'crm',
  'support',
  'projects',
  'finance',
  'hr',
  'marketing',
  'research',
  'website',
  'analytics',
  'knowledge',
  'documents',
  'automation',
];

export const FEATURE_LABELS = {
  crm: 'CRM',
  support: 'Support',
  projects: 'Projects',
  finance: 'Finance',
  hr: 'HR',
  marketing: 'Marketing',
  research: 'Research',
  website: 'Website',
  analytics: 'Analytics',
  knowledge: 'Knowledge',
  documents: 'Documents',
  automation: 'Automation',
};

export function isValidFeatureKey(key) {
  return FEATURE_KEYS.includes(key);
}
