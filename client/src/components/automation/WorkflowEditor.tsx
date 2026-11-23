import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, FlaskConical, Plus, Save, Trash2, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export interface Condition {
  field: string;
  op: string;
  value?: string;
}
export interface Step {
  type: string;
  config: Record<string, unknown>;
  continueOnError?: boolean;
}
export interface WorkflowDraft {
  id?: string;
  name: string;
  description?: string | null;
  trigger_type: 'event' | 'schedule' | 'manual';
  trigger_event?: string | null;
  schedule?: { frequency: 'hourly' | 'daily' | 'weekly'; time?: string; weekday?: number } | null;
  conditions: Condition[];
  steps: Step[];
  is_active?: boolean;
}
export interface Catalog {
  triggers: Record<string, { label: string; vars: string[] }>;
  steps: Record<string, { label: string; fields: string[] }>;
  operators: string[];
  templates: (WorkflowDraft & { key: string; category: string })[];
}
interface RunLogEntry {
  step: number;
  label: string;
  status: 'ok' | 'error' | 'stopped';
  message: string;
}

export const fieldCls =
  'w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const OP_LABEL: Record<string, string> = {
  equals: 'is',
  not_equals: 'is not',
  contains: 'contains',
  not_contains: "doesn't contain",
  greater_than: '>',
  less_than: '<',
  is_empty: 'is empty',
  is_not_empty: 'is not empty',
};

// ---- variable insertion: clicking a {{chip}} drops it into the last focused field ----
type Inserter = (text: string) => void;
const InsertCtx = createContext<{ register: (fn: Inserter) => void } | null>(null);

function VarField({
  value,
  onChange,
  multiline,
  placeholder,
  rows = 3,
}: {
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  placeholder?: string;
  rows?: number;
}) {
  const ctx = useContext(InsertCtx);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const onFocus = () =>
    ctx?.register((text) => {
      const el = ref.current;
      const pos = el?.selectionStart ?? value.length;
      onChange(value.slice(0, pos) + text + value.slice(pos));
      requestAnimationFrame(() => {
        el?.focus();
        el?.setSelectionRange(pos + text.length, pos + text.length);
      });
    });
  return multiline ? (
    <textarea ref={ref} className={fieldCls} rows={rows} value={value} placeholder={placeholder} onFocus={onFocus} onChange={(e) => onChange(e.target.value)} />
  ) : (
    <input ref={ref} className={fieldCls} value={value} placeholder={placeholder} onFocus={onFocus} onChange={(e) => onChange(e.target.value)} />
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-xs text-slate-400">
      <span>{label}</span>
      {children}
    </label>
  );
}

function ConditionsEditor({ value, onChange, fields }: { value: Condition[]; onChange: (c: Condition[]) => void; fields: string[] }) {
  const set = (i: number, patch: Partial<Condition>) => onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <div className="space-y-2">
      {value.map((c, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1fr)_auto] gap-2">
          <input className={fieldCls} list="wf-fields" value={c.field} placeholder="client.status" onChange={(e) => set(i, { field: e.target.value })} />
          <select className={fieldCls} value={c.op} onChange={(e) => set(i, { op: e.target.value })}>
            {Object.entries(OP_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {c.op === 'is_empty' || c.op === 'is_not_empty' ? (
            <span />
          ) : (
            <input className={fieldCls} value={c.value ?? ''} placeholder="value" onChange={(e) => set(i, { value: e.target.value })} />
          )}
          <button type="button" className="rounded-lg px-2 text-slate-500 hover:text-red-400" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove condition">
            <X size={15} />
          </button>
        </div>
      ))}
      <datalist id="wf-fields">
        {fields.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
      <button type="button" className="flex items-center gap-1 text-xs text-accent-hover hover:underline" onClick={() => onChange([...value, { field: '', op: 'equals', value: '' }])}>
        <Plus size={13} /> Add condition
      </button>
    </div>
  );
}

function StepConfig({ step, onChange, fields }: { step: Step; onChange: (s: Step) => void; fields: string[] }) {
  const c = step.config as Record<string, string | number | Condition[] | undefined>;
  const str = (k: string) => (c[k] == null ? '' : String(c[k]));
  const set = (patch: Record<string, unknown>) => onChange({ ...step, config: { ...step.config, ...patch } });

  switch (step.type) {
    case 'send_whatsapp':
      return (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Labeled label="Send to">
              <select className={fieldCls} value={str('to') || 'client'} onChange={(e) => set({ to: e.target.value })}>
                <option value="client">The client (from the trigger)</option>
                <option value="phone">A phone number</option>
              </select>
            </Labeled>
            {str('to') === 'phone' && (
              <Labeled label="Phone number">
                <VarField value={str('phone')} onChange={(v) => set({ phone: v })} placeholder="+91 98xxxxxxxx" />
              </Labeled>
            )}
          </div>
          <Labeled label="Message">
            <VarField multiline value={str('message')} onChange={(v) => set({ message: v })} placeholder="வணக்கம் {{client.name}}!" />
          </Labeled>
        </div>
      );
    case 'notify':
      return (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Labeled label="Who">
              <select className={fieldCls} value={str('recipients') || 'admins'} onChange={(e) => set({ recipients: e.target.value })}>
                <option value="admins">All admins</option>
                <option value="client_owner">The client's owner</option>
                <option value="assignee">The task assignee</option>
                <option value="creator">Me (workflow creator)</option>
              </select>
            </Labeled>
            <Labeled label="Opens page (optional)">
              <Input value={str('link')} onChange={(e) => set({ link: e.target.value })} placeholder="/crm" />
            </Labeled>
          </div>
          <Labeled label="Title">
            <VarField value={str('title')} onChange={(v) => set({ title: v })} />
          </Labeled>
          <Labeled label="Message">
            <VarField multiline rows={2} value={str('body')} onChange={(v) => set({ body: v })} />
          </Labeled>
        </div>
      );
    case 'send_email':
      return (
        <div className="space-y-2">
          <Labeled label='To ("client" = the client&apos;s email, or an address / {{variable}})'>
            <VarField value={str('to') || 'client'} onChange={(v) => set({ to: v })} />
          </Labeled>
          <Labeled label="Subject">
            <VarField value={str('subject')} onChange={(v) => set({ subject: v })} />
          </Labeled>
          <Labeled label="Body">
            <VarField multiline rows={4} value={str('body')} onChange={(v) => set({ body: v })} />
          </Labeled>
        </div>
      );
    case 'create_task':
      return (
        <div className="space-y-2">
          <Labeled label="Task title">
            <VarField value={str('title')} onChange={(v) => set({ title: v })} />
          </Labeled>
          <Labeled label="Description">
            <VarField multiline rows={2} value={str('description')} onChange={(v) => set({ description: v })} />
          </Labeled>
          <div className="grid gap-2 sm:grid-cols-2">
            <Labeled label="Priority">
              <select className={fieldCls} value={str('priority') || 'medium'} onChange={(e) => set({ priority: e.target.value })}>
                {['low', 'medium', 'high', 'urgent'].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </Labeled>
            <Labeled label="Due in (days)">
              <Input type="number" min={0} value={str('dueInDays')} onChange={(e) => set({ dueInDays: e.target.value ? Number(e.target.value) : undefined })} />
            </Labeled>
          </div>
          <p className="text-[11px] text-slate-500">Added to the project from the trigger (project / task / invoice events).</p>
        </div>
      );
    case 'update_client':
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <Labeled label="Set status">
            <select className={fieldCls} value={str('status')} onChange={(e) => set({ status: e.target.value || undefined })}>
              <option value="">Don't change</option>
              {['lead', 'active', 'paused', 'churned'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Labeled>
          <Labeled label="Add tag">
            <VarField value={str('addTag')} onChange={(v) => set({ addTag: v })} placeholder="hot-lead" />
          </Labeled>
        </div>
      );
    case 'add_note':
      return (
        <Labeled label="Note">
          <VarField multiline rows={2} value={str('content')} onChange={(v) => set({ content: v })} />
        </Labeled>
      );
    case 'ai_generate':
      return (
        <div className="space-y-1">
          <Labeled label="What should the AI write?">
            <VarField multiline rows={4} value={str('prompt')} onChange={(v) => set({ prompt: v })} placeholder="Write a warm Tamil follow-up to {{client.name}} about {{deal.title}}…" />
          </Labeled>
          <p className="text-[11px] text-slate-500">
            Use its text in later steps with <code className="text-slate-300">{'{{last.output}}'}</code>.
          </p>
        </div>
      );
    case 'delay':
      return (
        <div className="grid grid-cols-2 gap-2">
          <Labeled label="Wait">
            <Input type="number" min={1} value={str('amount') || '1'} onChange={(e) => set({ amount: Number(e.target.value) || 1 })} />
          </Labeled>
          <Labeled label="Unit">
            <select className={fieldCls} value={str('unit') || 'hours'} onChange={(e) => set({ unit: e.target.value })}>
              {['minutes', 'hours', 'days'].map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </Labeled>
        </div>
      );
    case 'filter':
      return (
        <div className="space-y-1">
          <p className="text-[11px] text-slate-500">Stops here unless all of these are true (records are re-checked after a wait).</p>
          <ConditionsEditor value={(c.conditions as Condition[]) || []} onChange={(v) => set({ conditions: v })} fields={fields} />
        </div>
      );
    case 'webhook':
      return (
        <Labeled label="URL (receives the event + records as JSON)">
          <VarField value={str('url')} onChange={(v) => set({ url: v })} placeholder="https://hooks.zapier.com/…" />
        </Labeled>
      );
    case 'send_call_link':
      return (
        <div className="space-y-2">
          <Labeled label="Goal for the AI sales call">
            <VarField value={str('objective')} onChange={(v) => set({ objective: v })} />
          </Labeled>
          <Labeled label="WhatsApp message (must include {{call.link}})">
            <VarField multiline rows={2} value={str('message')} onChange={(v) => set({ message: v })} />
          </Labeled>
        </div>
      );
    default:
      return null;
  }
}

function defaultConfig(type: string): Record<string, unknown> {
  switch (type) {
    case 'send_whatsapp':
      return { to: 'client', message: '' };
    case 'notify':
      return { recipients: 'admins', title: '', body: '' };
    case 'send_email':
      return { to: 'client', subject: '', body: '' };
    case 'delay':
      return { amount: 1, unit: 'days' };
    case 'filter':
      return { conditions: [] };
    case 'send_call_link':
      return { objective: '', message: 'Hi {{client.name}}, tap to talk to us now: {{call.link}}' };
    default:
      return {};
  }
}

export function WorkflowEditor({ initial, catalog, onClose, onSaved }: { initial: WorkflowDraft; catalog: Catalog; onClose: () => void; onSaved: () => void }) {
  const [wf, setWf] = useState<WorkflowDraft>(initial);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testLog, setTestLog] = useState<{ log: RunLogEntry[]; status: string; sample?: string | null } | null>(null);
  const [addType, setAddType] = useState('send_whatsapp');
  const inserterRef = useRef<Inserter | null>(null);

  const triggerVars = wf.trigger_type === 'event' && wf.trigger_event ? catalog.triggers[wf.trigger_event]?.vars ?? [] : [];
  const vars = [
    ...triggerVars,
    ...(wf.trigger_type !== 'event' ? ['business.snapshot'] : []),
    ...(wf.steps.some((s) => s.type === 'ai_generate') ? ['last.output'] : []),
    'now',
  ];
  const fields = Array.from(new Set([...triggerVars, 'client.status', 'client.source', 'client.city', 'invoice.status', 'invoice.total_amount', 'deal.value', 'task.priority', 'event.outcome']));

  const payload = () => ({
    name: wf.name,
    description: wf.description || null,
    trigger_type: wf.trigger_type,
    trigger_event: wf.trigger_type === 'event' ? wf.trigger_event : null,
    schedule: wf.trigger_type === 'schedule' ? wf.schedule || { frequency: 'daily', time: '09:00' } : null,
    conditions: wf.conditions.filter((c) => c.field),
    steps: wf.steps,
  });

  const errorText = (err: unknown) => {
    const e = err as { response?: { data?: { message?: string; error?: string; issues?: { message: string }[] } } };
    return e.response?.data?.issues?.[0]?.message || e.response?.data?.message || e.response?.data?.error || 'Something went wrong';
  };

  async function save() {
    setSaving(true);
    try {
      if (wf.id) await api.put(`/automation/workflows/${wf.id}`, payload());
      else await api.post('/automation/workflows', { ...payload(), is_active: true });
      toast.success(wf.id ? 'Workflow updated' : 'Workflow created and turned on');
      onSaved();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    setTesting(true);
    setTestLog(null);
    try {
      const { data } = await api.post(`/automation/workflows/draft/test`, payload());
      setTestLog({ log: data.run.log, status: data.run.status, sample: data.sample?.client });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setTesting(false);
    }
  }

  const setStep = (i: number, s: Step) => setWf({ ...wf, steps: wf.steps.map((x, j) => (j === i ? s : x)) });
  const moveStep = (i: number, d: -1 | 1) => {
    const steps = [...wf.steps];
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    [steps[i], steps[j]] = [steps[j], steps[i]];
    setWf({ ...wf, steps });
  };

  return (
    <InsertCtx.Provider value={{ register: (fn) => (inserterRef.current = fn) }}>
      <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
        <div className="flex h-full w-full max-w-3xl flex-col bg-background shadow-2xl" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between border-b border-surface-border px-5 py-3">
            <h2 className="text-base font-semibold text-slate-100">{wf.id ? 'Edit workflow' : 'New workflow'}</h2>
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-surface-raised" aria-label="Close">
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Labeled label="Name">
                <Input value={wf.name} onChange={(e) => setWf({ ...wf, name: e.target.value })} placeholder="Welcome new leads" />
              </Labeled>
              <Labeled label="Description (optional)">
                <Input value={wf.description || ''} onChange={(e) => setWf({ ...wf, description: e.target.value })} />
              </Labeled>
            </div>

            <section className="space-y-3 rounded-xl border border-surface-border p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent-hover">When</p>
              <div className="flex gap-1 rounded-lg bg-surface-raised p-1 text-sm">
                {(['event', 'schedule', 'manual'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setWf({ ...wf, trigger_type: t, schedule: t === 'schedule' ? wf.schedule || { frequency: 'daily', time: '09:00' } : wf.schedule })}
                    className={clsx('flex-1 rounded-md px-3 py-1.5', wf.trigger_type === t ? 'bg-surface text-slate-100 shadow' : 'text-slate-400')}
                  >
                    {t === 'event' ? 'Something happens' : t === 'schedule' ? 'On a schedule' : 'I run it'}
                  </button>
                ))}
              </div>
              {wf.trigger_type === 'event' && (
                <select className={fieldCls} value={wf.trigger_event || ''} onChange={(e) => setWf({ ...wf, trigger_event: e.target.value })}>
                  <option value="">Choose an event…</option>
                  {Object.entries(catalog.triggers).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              )}
              {wf.trigger_type === 'schedule' && wf.schedule && (
                <div className="grid gap-2 sm:grid-cols-3">
                  <select className={fieldCls} value={wf.schedule.frequency} onChange={(e) => setWf({ ...wf, schedule: { ...wf.schedule!, frequency: e.target.value as 'daily' } })}>
                    <option value="hourly">Every hour</option>
                    <option value="daily">Every day</option>
                    <option value="weekly">Every week</option>
                  </select>
                  {wf.schedule.frequency !== 'hourly' && (
                    <input type="time" className={fieldCls} value={wf.schedule.time || '09:00'} onChange={(e) => setWf({ ...wf, schedule: { ...wf.schedule!, time: e.target.value } })} />
                  )}
                  {wf.schedule.frequency === 'weekly' && (
                    <select className={fieldCls} value={wf.schedule.weekday ?? 1} onChange={(e) => setWf({ ...wf, schedule: { ...wf.schedule!, weekday: Number(e.target.value) } })}>
                      {WEEKDAYS.map((d, i) => (
                        <option key={d} value={i}>
                          {d}
                        </option>
                      ))}
                    </select>
                  )}
                  <p className="text-[11px] text-slate-500 sm:col-span-3">India time (IST).</p>
                </div>
              )}
              {wf.trigger_type !== 'manual' && (
                <div className="space-y-1 pt-1">
                  <p className="text-xs text-slate-400">Only if (optional)</p>
                  <ConditionsEditor value={wf.conditions} onChange={(conditions) => setWf({ ...wf, conditions })} fields={fields} />
                </div>
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-accent-hover">Then</p>
                <div className="flex flex-wrap items-center justify-end gap-1">
                  <span className="mr-1 text-[11px] text-slate-500">Insert:</span>
                  {vars.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => (inserterRef.current ? inserterRef.current(`{{${v}}}`) : toast.info('Click into a text field first'))}
                      className="rounded-md bg-surface-raised px-1.5 py-0.5 font-mono text-[11px] text-slate-300 hover:bg-accent/20 hover:text-accent-hover"
                    >
                      {`{{${v}}}`}
                    </button>
                  ))}
                </div>
              </div>

              {wf.steps.map((step, i) => (
                <div key={i} className="rounded-xl border border-surface-border bg-surface p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/20 text-xs font-semibold text-accent-hover">{i + 1}</span>
                    <p className="flex-1 text-sm font-medium text-slate-100">{catalog.steps[step.type]?.label || step.type}</p>
                    <button type="button" onClick={() => moveStep(i, -1)} className="p-1 text-slate-500 hover:text-slate-200" aria-label="Move up">
                      <ArrowUp size={14} />
                    </button>
                    <button type="button" onClick={() => moveStep(i, 1)} className="p-1 text-slate-500 hover:text-slate-200" aria-label="Move down">
                      <ArrowDown size={14} />
                    </button>
                    <button type="button" onClick={() => setWf({ ...wf, steps: wf.steps.filter((_, j) => j !== i) })} className="p-1 text-slate-500 hover:text-red-400" aria-label="Remove step">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <StepConfig step={step} onChange={(s) => setStep(i, s)} fields={fields} />
                  {step.type !== 'delay' && step.type !== 'filter' && (
                    <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                      <input type="checkbox" checked={!!step.continueOnError} onChange={(e) => setStep(i, { ...step, continueOnError: e.target.checked })} />
                      Keep going if this step fails
                    </label>
                  )}
                </div>
              ))}

              <div className="flex gap-2">
                <select className={fieldCls} value={addType} onChange={(e) => setAddType(e.target.value)}>
                  {Object.entries(catalog.steps).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <Button variant="outline" onClick={() => setWf({ ...wf, steps: [...wf.steps, { type: addType, config: defaultConfig(addType) }] })}>
                  <Plus size={14} /> Add step
                </Button>
              </div>
            </section>

            {testLog && (
              <section className="space-y-2 rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                  Test run (nothing was sent){testLog.sample ? ` — sample client: ${testLog.sample}` : ''}
                </p>
                {testLog.log.map((l, i) => (
                  <p key={i} className={clsx('text-sm', l.status === 'error' ? 'text-red-400' : l.status === 'stopped' ? 'text-amber-300' : 'text-slate-300')}>
                    <span className="mr-1 text-xs text-slate-500">{l.step ? `${l.step}.` : '•'}</span>
                    {l.message}
                  </p>
                ))}
              </section>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-surface-border px-5 py-3">
            <Button variant="outline" onClick={test} disabled={testing || wf.steps.length === 0}>
              <FlaskConical size={15} /> {testing ? 'Testing…' : 'Test (dry run)'}
            </Button>
            <Button onClick={save} disabled={saving || !wf.name.trim() || wf.steps.length === 0}>
              <Save size={15} /> {wf.id ? 'Save' : 'Save & turn on'}
            </Button>
          </div>
        </div>
      </div>
    </InsertCtx.Provider>
  );
}
