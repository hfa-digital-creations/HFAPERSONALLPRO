import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertTriangle, Bot, CheckCircle2, ImagePlus, Loader2, RefreshCw, Rocket, Sparkles, Wand2 } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { fetchMediaBlob } from '@/lib/mediaBlob';
import { toast } from '@/store/toast.store';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

type Status = 'analyzing' | 'questions' | 'planning' | 'ready' | 'publishing' | 'published' | 'failed';
interface Question {
  id: string;
  question: string;
  type: 'single' | 'multi' | 'text';
  options?: { value: string; label: string }[];
  recommended?: string;
  placeholder?: string;
  allowCustom?: boolean;
}
interface Plan {
  name: string;
  objectiveLabel: string;
  pageName?: string;
  dailyBudget: number;
  durationDays: number;
  audience: { cities: { name: string }[]; radiusKm: number; ageMin: number; ageMax: number; genders: string; interests: { name: string }[] };
  ads: { angle?: string; primaryText: string; headline?: string; description?: string; creativeIndex: number }[];
  warnings?: string[];
}
interface Draft {
  id: string;
  brief: string;
  status: Status;
  progress: string | null;
  error: string | null;
  strategy: { summary?: string; recommendedObjective?: string; why?: string; points?: string[] } | null;
  questions: Question[];
  answers: Record<string, string>;
  plan: Plan | null;
  creatives: { variant: number; source: 'upload' | 'generated'; kind?: 'image' | 'video'; key?: string }[];
  result: { status?: string; campaignId?: string } | null;
  report: string | null;
}

const errorText = (err: unknown) => (err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Something went wrong';

/** Image or video from an authenticated endpoint (<img>/<video> can't send the login token). */
function AuthMedia({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [media, setMedia] = useState<{ url: string; video: boolean } | null>(null);
  useEffect(() => {
    let u: string | null = null;
    fetchMediaBlob(src)
      .then((blob) => {
        u = URL.createObjectURL(blob);
        setMedia({ url: u, video: blob.type.startsWith('video/') });
      })
      .catch(() => setMedia(null));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [src]);
  if (!media) return <div className={clsx(className, 'animate-pulse bg-surface-raised')} />;
  return media.video ? <video src={media.url} controls playsInline className={clsx(className, 'bg-black')} /> : <img src={media.url} alt={alt} className={className} />;
}

function Questions({ draft, onSubmitted }: { draft: Draft; onSubmitted: () => void }) {
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(draft.questions.map((q) => [q.id, draft.answers?.[q.id] ?? q.recommended ?? '']))
  );
  const [photos, setPhotos] = useState<File[]>([]);
  const submit = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('answers', JSON.stringify(answers));
      photos.forEach((p) => fd.append('photos', p));
      return api.post(`/crm/meta/agent/${draft.id}/answers`, fd);
    },
    onSuccess: onSubmitted,
    onError: (err) => toast.error(errorText(err)),
  });
  const set = (id: string, v: string) => setAnswers((a) => ({ ...a, [id]: v }));
  const s = draft.strategy || {};

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent-hover">My recommendation</p>
        <p className="mt-1 text-sm font-medium text-slate-100">{s.summary}</p>
        {s.why && <p className="mt-1 text-sm text-slate-300">{s.why}</p>}
        {!!s.points?.length && (
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-slate-400">
            {s.points.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-sm text-slate-300">A few questions — my recommended answers are already selected:</p>
      {draft.questions.map((q, i) => (
        <div key={q.id} className="space-y-1.5">
          <p className="text-sm text-slate-100">
            {i + 1}. {q.question}
          </p>
          {q.type === 'text' ? (
            <Input value={answers[q.id] || ''} placeholder={q.placeholder} onChange={(e) => set(q.id, e.target.value)} />
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {(q.options || []).map((o) => {
                const multi = q.type === 'multi';
                const selected = multi ? (answers[q.id] || '').split('|').includes(o.value) : answers[q.id] === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => {
                      if (!multi) return set(q.id, o.value);
                      const cur = (answers[q.id] || '').split('|').filter(Boolean);
                      set(q.id, (selected ? cur.filter((x) => x !== o.value) : [...cur, o.value]).join('|'));
                    }}
                    className={clsx(
                      'rounded-full border px-3 py-1 text-xs',
                      selected ? 'border-accent bg-accent/20 text-accent-hover' : 'border-surface-border text-slate-300 hover:bg-surface-raised'
                    )}
                  >
                    {o.label}
                    {q.recommended === o.value && ' ★'}
                  </button>
                );
              })}
              {q.allowCustom && (
                <Input
                  type="number"
                  min={100}
                  className="!w-32"
                  placeholder="Other ₹"
                  value={(q.options || []).some((o) => o.value === answers[q.id]) ? '' : answers[q.id] || ''}
                  onChange={(e) => set(q.id, e.target.value)}
                />
              )}
            </div>
          )}
          {q.id === 'creative' && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-surface-border p-3 text-xs text-slate-400 hover:bg-surface-raised">
              <ImagePlus size={16} />
              {photos.length
                ? photos.map((p) => `${p.name} (${(p.size / 1024 / 1024).toFixed(1)} MB)`).join(', ')
                : answers.creative === 'upload'
                  ? 'Choose up to 3 images (JPG/PNG) or videos (MP4/MOV, up to 200 MB)'
                  : 'Optional: add your own images or videos (JPG/PNG/MP4/MOV) — they replace the posters for the first ads'}
              <input
                type="file"
                accept="image/jpeg,image/png,video/mp4,video/quicktime"
                multiple
                className="hidden"
                onChange={(e) => setPhotos(Array.from(e.target.files || []).slice(0, 3))}
              />
            </label>
          )}
        </div>
      ))}
      <Button onClick={() => submit.mutate()} disabled={submit.isPending || (answers.creative === 'upload' && !photos.length)}>
        {submit.isPending ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} Build my campaign
      </Button>
    </div>
  );
}

function Preview({ draft, canManage, onPublished, onEdit }: { draft: Draft; canManage: boolean; onPublished: () => void; onEdit: () => void }) {
  const p = draft.plan!;
  const total = p.durationDays ? p.dailyBudget * p.durationDays : null;
  const qc = useQueryClient();
  const [replacing, setReplacing] = useState<number | null>(null);
  async function replaceMedia(variant: number, file: File) {
    if (file.size > 200 * 1024 * 1024) return toast.error('That file is over 200 MB.');
    setReplacing(variant);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.post(`/crm/meta/agent/${draft.id}/creatives/${variant}`, fd);
      toast.success(`Ad ${variant + 1} now uses your ${file.type.startsWith('video/') ? 'video' : 'image'}.`);
      await qc.invalidateQueries({ queryKey: ['meta-agent-draft', draft.id] });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setReplacing(null);
    }
  }
  const publish = useMutation({
    mutationFn: async () => api.post(`/crm/meta/agent/${draft.id}/publish`),
    onSuccess: onPublished,
    onError: (err) => toast.error(errorText(err)),
  });
  async function confirmPublish() {
    const ok = await confirmAction({
      title: 'Publish this campaign?',
      message: `"${p.name}" will go live on Meta and spend up to ₹${p.dailyBudget.toLocaleString('en-IN')} per day${total ? ` for ${p.durationDays} days (about ₹${total.toLocaleString('en-IN')} total)` : ' until you stop it'}. Ads start after Meta's review.`,
      danger: true,
    });
    if (ok) publish.mutate();
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            ['Campaign', p.name],
            ['Goal', p.objectiveLabel],
            ['Budget', `₹${p.dailyBudget.toLocaleString('en-IN')}/day${total ? ` · ~₹${total.toLocaleString('en-IN')}` : ''}`],
            ['Runs', p.durationDays ? `${p.durationDays} days` : 'Until stopped'],
            ['Page', p.pageName || '—'],
            ['Where', p.audience.cities.map((c) => c.name).join(', ') || 'India'],
            ['Who', `${p.audience.ageMin}–${p.audience.ageMax} · ${p.audience.genders}`],
            ['Interests', p.audience.interests.map((i) => i.name).join(', ') || 'Broad'],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-lg bg-surface-raised/60 p-2.5">
            <p className="text-[11px] text-slate-500">{k}</p>
            <p className="text-slate-100">{v}</p>
          </div>
        ))}
      </div>

      {!!p.warnings?.length && (
        <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          {p.warnings.map((w, i) => (
            <p key={i} className="flex gap-1.5">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {w}
            </p>
          ))}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        {p.ads.map((ad, i) => {
          const c = draft.creatives.find((x) => x.variant === ad.creativeIndex);
          return (
            <div key={i} className="overflow-hidden rounded-xl border border-surface-border bg-surface">
              {c && <AuthMedia key={c.key} src={`/crm/meta/agent/${draft.id}/creatives/${c.variant}?v=${encodeURIComponent(c.key || '')}`} alt={`Ad ${i + 1}`} className="aspect-square w-full object-cover" />}
              <div className="space-y-1 p-3 text-xs">
                <label className="mb-1 inline-flex cursor-pointer items-center gap-1 rounded-md border border-surface-border px-2 py-1 text-[11px] text-slate-300 hover:bg-surface-raised">
                  {replacing === ad.creativeIndex ? <Loader2 size={12} className="animate-spin" /> : <ImagePlus size={12} />} Replace with my image/video
                  <input
                    type="file"
                    accept="image/jpeg,image/png,video/mp4,video/quicktime"
                    className="hidden"
                    disabled={replacing !== null}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) replaceMedia(ad.creativeIndex, file);
                    }}
                  />
                </label>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">
                  Ad {i + 1} · {c?.source === 'upload' ? (c.kind === 'video' ? 'your video' : 'your image') : 'designed poster'}
                  {ad.angle ? ` · ${ad.angle}` : ''}
                </p>
                {ad.headline && <p className="text-sm font-medium text-slate-100">{ad.headline}</p>}
                <p className="whitespace-pre-wrap text-slate-300">{ad.primaryText}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={confirmPublish} disabled={!canManage || publish.isPending} title={canManage ? '' : 'Reconnect Meta first'}>
          {publish.isPending ? <Loader2 size={15} className="animate-spin" /> : <Rocket size={15} />} Publish campaign
        </Button>
        <Button variant="outline" onClick={onEdit}>
          Change answers
        </Button>
      </div>
      {!canManage && <p className="text-xs text-amber-300">Reconnect Meta (banner above) to publish.</p>}
    </div>
  );
}

export function MetaCampaignAgent({ adAccountId, canManage, onPublished }: { adAccountId: string; canManage: boolean; onPublished: () => void }) {
  const qc = useQueryClient();
  const [brief, setBrief] = useState('');
  // The voice/chat assistant opens this page with ?agent=<draftId>, so the
  // campaign it's working on shows up here and updates live.
  const [searchParams] = useSearchParams();
  const linkedId = searchParams.get('agent');
  const [activeId, setActiveId] = useState<string | null>(linkedId);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (linkedId) {
      setActiveId(linkedId);
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['meta-agent-draft', linkedId] });
    }
  }, [linkedId, qc]);

  const { data: history } = useQuery<{ drafts: { id: string; brief: string; status: Status; name: string | null; created_at: string }[] }>({
    queryKey: ['meta-agent-drafts', adAccountId],
    queryFn: async () => (await api.get('/crm/meta/agent', { params: { adAccountId } })).data,
  });
  const { data } = useQuery<{ draft: Draft }>({
    queryKey: ['meta-agent-draft', activeId],
    queryFn: async () => (await api.get(`/crm/meta/agent/${activeId}`)).data,
    enabled: !!activeId,
    refetchInterval: (q) => (['analyzing', 'planning', 'publishing'].includes(q.state.data?.draft.status || '') ? 2000 : false),
  });
  const draft = data?.draft;
  const refreshDraft = () => qc.invalidateQueries({ queryKey: ['meta-agent-draft', activeId] });

  useEffect(() => {
    if (!draft?.status) return;
    // Keep the history menu's status labels current.
    qc.invalidateQueries({ queryKey: ['meta-agent-drafts', adAccountId] });
    if (draft.status === 'published') onPublished();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.status]);

  const start = useMutation({
    mutationFn: async () => (await api.post('/crm/meta/agent', { adAccountId, brief })).data.draft as Draft,
    onSuccess: (d) => {
      setActiveId(d.id);
      setEditing(false);
      setBrief('');
      qc.invalidateQueries({ queryKey: ['meta-agent-drafts', adAccountId] });
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const busy = draft && ['analyzing', 'planning', 'publishing'].includes(draft.status);

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot size={18} className="text-accent-hover" />
          <div>
            <p className="text-sm font-semibold text-slate-100">AI Campaign Agent</p>
            <p className="text-xs text-slate-500">Tell me what to advertise — I'll plan it, ask what I need, design the posters, publish it and report back.</p>
          </div>
        </div>
        {!!history?.drafts.length && (
          <select
            className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-200"
            value={activeId || ''}
            onChange={(e) => {
              setActiveId(e.target.value || null);
              setEditing(false);
            }}
          >
            <option value="">+ New campaign</option>
            {history.drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {(d.name || d.brief).slice(0, 48)} · {d.status}
              </option>
            ))}
          </select>
        )}
      </div>

      {!activeId || !draft ? (
        <div className="space-y-2">
          <textarea
            className="min-h-[80px] w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="e.g. “Create a campaign for social media management with shoots — our social media handling combo” or “சேலம்ல website development-க்கு leads வேணும்”"
          />
          <Button onClick={() => start.mutate()} disabled={start.isPending || brief.trim().length < 5}>
            {start.isPending ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Start
          </Button>
        </div>
      ) : (
        <>
          <p className="rounded-lg bg-surface-raised/60 px-3 py-2 text-xs text-slate-400">
            <span className="text-slate-500">Brief: </span>
            {draft.brief}
          </p>
          {busy && (
            <p className="flex items-center gap-2 text-sm text-slate-300">
              <Loader2 size={15} className="animate-spin text-accent-hover" /> {draft.progress || 'Working…'}
            </p>
          )}
          {draft.status === 'failed' && (
            <div className="space-y-2">
              <p className="flex items-start gap-2 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {draft.error}
              </p>
              {draft.plan ? (
                <Button variant="outline" onClick={() => setEditing(false)}>
                  <RefreshCw size={14} /> Review the plan again
                </Button>
              ) : (
                <Button variant="outline" onClick={() => setActiveId(null)}>
                  Start over
                </Button>
              )}
            </div>
          )}
          {(draft.status === 'questions' || editing) && draft.questions.length > 0 && (
            <Questions
              draft={draft}
              onSubmitted={() => {
                setEditing(false);
                refreshDraft();
              }}
            />
          )}
          {!editing && (draft.status === 'ready' || (draft.status === 'failed' && draft.plan)) && draft.plan && (
            <Preview draft={draft} canManage={canManage} onPublished={refreshDraft} onEdit={() => setEditing(true)} />
          )}
          {draft.status === 'published' && (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm text-emerald-300">
                <CheckCircle2 size={16} /> Published{draft.result?.status === 'ACTIVE' ? ' and switched on' : ''} — here's what I did:
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {draft.creatives.map((c) => (
                  <AuthMedia key={c.variant} src={`/crm/meta/agent/${draft.id}/creatives/${c.variant}`} alt={`Ad ${c.variant + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                ))}
              </div>
              {draft.report && (
                <div className="prose-doc rounded-lg border border-surface-border p-4">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: (pr) => <a {...pr} target="_blank" rel="noreferrer" /> }}>
                    {draft.report}
                  </ReactMarkdown>
                </div>
              )}
              <Button variant="outline" onClick={() => setActiveId(null)}>
                <Sparkles size={14} /> New campaign
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
