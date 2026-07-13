import { Construction } from 'lucide-react';
import { Card } from '@/components/ui/Card';

interface PlaceholderPageProps {
  title: string;
  phase: string;
}

export function PlaceholderPage({ title, phase }: PlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-slate-100">{title}</h1>
      <Card className="flex flex-col items-center justify-center gap-3 py-16 text-center">
        <Construction className="text-slate-500" size={28} />
        <p className="text-sm text-slate-300">{title} is planned for {phase} of the roadmap.</p>
        <p className="max-w-md text-xs text-slate-500">
          The core platform (auth, dashboard, CRM, projects, AI assistant) is live. This module will be
          built on top of the same shared memory and knowledge base once earlier phases are complete.
        </p>
      </Card>
    </div>
  );
}
