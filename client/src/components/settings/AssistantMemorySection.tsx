import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Brain, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Fact {
  fact_key: string;
  fact_value: string;
  updated_at: string;
}

const label = (k: string) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/**
 * What the assistant remembers about you — saved when you tell it things
 * like "call me Ashik" in chat or voice. Used in every conversation until
 * you change or delete it.
 */
export function AssistantMemorySection() {
  const qc = useQueryClient();
  const { data } = useQuery<{ facts: Fact[] }>({ queryKey: ['assistant-memory'], queryFn: async () => (await api.get('/ai/memory/facts')).data });
  const facts = data?.facts ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['assistant-memory'] });

  const save = useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => api.put('/ai/memory/facts', { key, value }),
    onSuccess: () => {
      setEditing(null);
      setNewKey('');
      setNewValue('');
      refresh();
    },
    onError: () => toast.error('Could not save'),
  });
  const remove = useMutation({
    mutationFn: async (key: string) => api.delete(`/ai/memory/facts/${encodeURIComponent(key)}`),
    onSuccess: refresh,
  });

  return (
    <Card className="space-y-4">
      <div className="flex items-center gap-2">
        <Brain size={16} className="text-accent-hover" />
        <div>
          <p className="text-sm font-semibold text-slate-200">What the assistant remembers about you</p>
          <p className="text-xs text-slate-500">
            Tell it things in chat or voice — “என்னை Ashik-னு கூப்பிடு”, “reply in Tamil” — and it remembers them in every conversation until you change them here or tell it to forget.
          </p>
        </div>
      </div>

      {facts.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing yet.</p>
      ) : (
        <div className="divide-y divide-surface-border rounded-lg border border-surface-border">
          {facts.map((f) => (
            <div key={f.fact_key} className="flex items-center gap-3 px-3 py-2">
              <span className="w-40 shrink-0 text-xs text-slate-400">{label(f.fact_key)}</span>
              {editing === f.fact_key ? (
                <>
                  <Input className="flex-1" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
                  <Button variant="ghost" className="!px-2" onClick={() => save.mutate({ key: f.fact_key, value: draft })} disabled={!draft.trim()} title="Save">
                    <Check size={15} />
                  </Button>
                  <Button variant="ghost" className="!px-2" onClick={() => setEditing(null)} title="Cancel">
                    <X size={15} />
                  </Button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-200">{f.fact_value}</span>
                  <Button
                    variant="ghost"
                    className="!px-2"
                    title="Edit"
                    onClick={() => {
                      setEditing(f.fact_key);
                      setDraft(f.fact_value);
                    }}
                  >
                    <Pencil size={14} />
                  </Button>
                  <Button variant="ghost" className="!px-2 hover:!text-red-400" title="Forget" onClick={() => remove.mutate(f.fact_key)}>
                    <Trash2 size={14} />
                  </Button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="What (e.g. preferred name)" className="sm:w-48" />
        <Input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="Value (e.g. Ashik)" className="flex-1" />
        <Button variant="outline" onClick={() => save.mutate({ key: newKey, value: newValue })} disabled={!newKey.trim() || !newValue.trim()}>
          <Plus size={14} /> Add
        </Button>
      </div>
    </Card>
  );
}
