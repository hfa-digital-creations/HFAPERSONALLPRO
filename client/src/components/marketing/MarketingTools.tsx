import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Loader2, Wand2 } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Markdown, fieldCls } from './StrategyLab';

interface Tool {
  label: string;
  description: string;
  fields: string[];
}

const FIELD_LABEL: Record<string, string> = {
  topic: 'Topic / idea',
  audience: 'Audience',
  language: 'Language',
  product: 'Product or service',
  offer: 'Offer (optional)',
  price: 'Price',
};
const LANGUAGES = ['Tamil + English mix', 'Tamil', 'English', 'Hindi', 'Telugu', 'Malayalam', 'Kannada'];

export function MarketingTools() {
  const { data } = useQuery<{ tools: Record<string, Tool> }>({ queryKey: ['marketing-tools'], queryFn: async () => (await api.get('/marketing/tools')).data, staleTime: Infinity });
  const [active, setActive] = useState('hooks');
  const [inputs, setInputs] = useState<Record<string, string>>({ language: 'Tamil + English mix' });
  const [result, setResult] = useState<{ output: string; sources?: { title: string; url: string }[] } | null>(null);
  const run = useMutation({
    mutationFn: async () => (await api.post(`/marketing/tools/${active}`, inputs)).data,
    onSuccess: setResult,
    onError: (err: { response?: { data?: { error?: string } } }) => toast.error(err.response?.data?.error || 'The tool failed'),
  });
  const tools = data?.tools || {};
  const tool = tools[active];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      <div className="space-y-2">
        {Object.entries(tools).map(([key, t]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setActive(key);
              setResult(null);
            }}
            className={clsx('w-full rounded-xl border p-3 text-left transition-colors', active === key ? 'border-accent/60 bg-accent/10' : 'border-surface-border bg-surface hover:border-accent/30')}
          >
            <p className="text-sm font-medium text-slate-100">{t.label}</p>
            <p className="mt-0.5 text-xs text-slate-400">{t.description}</p>
          </button>
        ))}
      </div>
      <div className="space-y-4">
        {tool && (
          <Card className="space-y-3 p-5">
            <p className="text-sm font-semibold text-slate-100">{tool.label}</p>
            {tool.fields.map((f) =>
              f === 'language' ? (
                <select key={f} className={fieldCls} value={inputs.language || LANGUAGES[0]} onChange={(e) => setInputs({ ...inputs, language: e.target.value })}>
                  {LANGUAGES.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              ) : (
                <Input key={f} value={inputs[f] || ''} placeholder={FIELD_LABEL[f] || f} onChange={(e) => setInputs({ ...inputs, [f]: e.target.value })} />
              )
            )}
            <Button onClick={() => run.mutate()} disabled={run.isPending || !(inputs[tool.fields[0]] || '').trim()}>
              {run.isPending ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} {run.isPending ? 'Working…' : 'Run'}
            </Button>
          </Card>
        )}
        {result && (
          <Card className="space-y-3 p-5">
            <div className="flex justify-end">
              <Button variant="ghost" className="!px-2" title="Copy" onClick={() => navigator.clipboard.writeText(result.output).then(() => toast.success('Copied'))}>
                <Copy size={15} />
              </Button>
            </div>
            <Markdown>{result.output}</Markdown>
            {!!result.sources?.length && (
              <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-400">
                {result.sources.map((s, i) => (
                  <li key={i}>
                    <a href={s.url} target="_blank" rel="noreferrer" className="hover:text-accent-hover hover:underline">
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
