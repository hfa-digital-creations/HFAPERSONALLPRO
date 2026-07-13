import { Workflow, ExternalLink, Zap } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

const N8N_URL = 'http://localhost:5678';

const EXAMPLE_FLOW = [
  'Client pays',
  'Invoice marked paid',
  'Receipt generated',
  'Email sent',
  'CRM updated',
  'Dashboard updated',
];

export function AutomationPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Automation</h1>
        <p className="text-sm text-slate-500">Workflow automation, powered by a self-hosted n8n instance.</p>
      </div>

      <Card className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-accent/15 p-2 text-accent-hover">
            <Workflow size={20} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-200">n8n workflow builder</p>
            <p className="text-xs text-slate-500">
              Running at {N8N_URL} — default login: hfa_admin / hfa_dev_password (change in .env)
            </p>
          </div>
        </div>
        <Button onClick={() => window.open(N8N_URL, '_blank')}>
          <ExternalLink size={16} /> Open n8n
        </Button>
      </Card>

      <Card>
        <div className="mb-3 flex items-center gap-2">
          <Zap size={16} className="text-accent-hover" />
          <p className="text-sm font-semibold text-slate-200">Example workflow to build first</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
          {EXAMPLE_FLOW.map((step, i) => (
            <span key={step} className="flex items-center gap-2">
              <span className="rounded-full border border-surface-border px-3 py-1">{step}</span>
              {i < EXAMPLE_FLOW.length - 1 && <span className="text-slate-600">→</span>}
            </span>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          HFA OS doesn't push workflows into n8n automatically yet — build them visually in the n8n editor
          using its Postgres node pointed at this app's database, or its HTTP node against{' '}
          <code className="rounded bg-surface px-1 py-0.5">/api/*</code> once you issue it a service token.
        </p>
      </Card>
    </div>
  );
}
