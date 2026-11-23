import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertTriangle, CheckCircle2, Copy, Download, ExternalLink, FileAudio, Globe, Loader2, Mic, PenLine, RefreshCw, Sparkles, Square, Trash2, Type } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

type Status = 'analyzing' | 'competitors_ready' | 'questions_ready' | 'writing' | 'script_ready' | 'failed';

interface ProjectSummary {
  id: string;
  title: string;
  input_type: 'text' | 'url' | 'audio';
  status: Status;
  progress: string | null;
  created_at: string;
}
interface Competitor {
  name: string;
  website?: string;
  positioning?: string;
  strengths?: string[];
  weaknesses?: string[];
  onlinePresence?: string;
}
interface Project extends ProjectSummary {
  error: string | null;
  input_text: string | null;
  input_url: string | null;
  requirement: Record<string, unknown> | null;
  competitor_report: string | null;
  competitors: Competitor[];
  sources: { title: string; url: string; kind: string }[];
  live_search: boolean;
  script_language: string | null;
  script_type: string | null;
  script_plan: string | null;
  script_questions: { id: string; question: string; options: string[]; answer: string }[];
  script: string | null;
}
interface Meta {
  scriptTypes: Record<string, string>;
  languages: string[];
  search: { available: boolean; provider: string | null };
}

const STATUS_LABEL: Record<Status, string> = {
  analyzing: 'Analysing',
  competitors_ready: 'Competitors ready',
  questions_ready: 'Questions',
  writing: 'Writing',
  script_ready: 'Script ready',
  failed: 'Failed',
};
const fieldCls =
  'w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent';

function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-doc">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: (p) => <a {...p} target="_blank" rel="noreferrer" /> }}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

function errorText(err: unknown) {
  return (err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Something went wrong';
}

// ---------------- New brief ----------------

function NewBrief({ onCreated }: { onCreated: (id: string) => void }) {
  const [mode, setMode] = useState<'text' | 'url' | 'audio'>('text');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [competitorUrls, setCompetitorUrls] = useState('');
  const [audio, setAudio] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = rec.mimeType || 'audio/webm';
        setAudio(new File([new Blob(chunks, { type })], `voice-note.${type.includes('ogg') ? 'ogg' : 'webm'}`, { type }));
        setRecording(false);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast.error('Microphone access was blocked.');
    }
  }

  const create = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('inputType', mode);
      if (mode === 'text') fd.append('text', text);
      if (mode === 'url') fd.append('url', url);
      if (mode === 'audio' && audio) fd.append('audio', audio);
      if (competitorUrls.trim()) fd.append('competitorUrls', competitorUrls);
      return (await api.post('/research/studio', fd)).data.project as Project;
    },
    onSuccess: (p) => {
      setText('');
      setUrl('');
      setAudio(null);
      setCompetitorUrls('');
      onCreated(p.id);
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const ready = mode === 'text' ? text.trim().length >= 10 : mode === 'url' ? url.trim().length > 3 : !!audio;

  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2">
        <Sparkles size={16} className="text-accent-hover" />
        <p className="text-sm font-semibold text-slate-100">New client brief</p>
      </div>
      <div className="flex gap-1 rounded-lg bg-surface-raised p-1 text-sm">
        {(
          [
            ['text', 'Text', Type],
            ['url', 'Website', Globe],
            ['audio', 'Audio', FileAudio],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setMode(key)}
            className={clsx('flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5', mode === key ? 'bg-surface text-slate-100 shadow' : 'text-slate-400')}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {mode === 'text' && (
        <textarea
          className={clsx(fieldCls, 'min-h-[110px]')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste or type what the client wants — Tamil, Tanglish or English. e.g. “Salem-ல புது bridal studio, Instagram-ல மாசம் 10 bookings வேணும், budget 25k…”"
        />
      )}
      {mode === 'url' && <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="client-website.com" />}
      {mode === 'audio' && (
        <div className="space-y-2 rounded-lg border border-dashed border-surface-border p-4 text-center">
          {audio ? (
            <p className="text-sm text-slate-200">
              {audio.name} · {(audio.size / 1024 / 1024).toFixed(1)} MB{' '}
              <button type="button" className="ml-2 text-xs text-slate-400 underline" onClick={() => setAudio(null)}>
                remove
              </button>
            </p>
          ) : (
            <p className="text-xs text-slate-400">A client voice note or call recording (mp3, m4a, ogg, wav, webm — up to 20 MB)</p>
          )}
          <div className="flex justify-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-surface-border px-3 py-1.5 text-sm text-slate-200 hover:bg-surface-raised">
              <FileAudio size={14} /> Upload
              <input type="file" accept="audio/*,video/mp4,video/webm" className="hidden" onChange={(e) => setAudio(e.target.files?.[0] || null)} />
            </label>
            <button
              type="button"
              onClick={toggleRecording}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm',
                recording ? 'border-red-500 bg-red-500/15 text-red-300' : 'border-surface-border text-slate-200 hover:bg-surface-raised'
              )}
            >
              {recording ? <Square size={14} /> : <Mic size={14} />} {recording ? 'Stop recording' : 'Record'}
            </button>
          </div>
        </div>
      )}

      <label className="block space-y-1 text-xs text-slate-400">
        <span>Competitor websites you already know (optional, up to 5)</span>
        <Input value={competitorUrls} onChange={(e) => setCompetitorUrls(e.target.value)} placeholder="competitor1.com, competitor2.in" />
      </label>

      <Button className="w-full" onClick={() => create.mutate()} disabled={!ready || create.isPending}>
        {create.isPending ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Analyse requirement & competitors
      </Button>
    </Card>
  );
}

// ---------------- Project detail ----------------

function RequirementCard({ r }: { r: Record<string, unknown> }) {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(Boolean).join(', ') : v ? String(v) : null);
  const rows: [string, string | null][] = [
    ['Business', list(r.businessName)],
    ['Industry', list(r.industry)],
    ['Location', list(r.location)],
    ['Goals', list(r.goals)],
    ['Audience', list(r.targetAudience)],
    ['Services needed', list(r.servicesNeeded)],
    ['Budget', list(r.budget)],
    ['Timeline', list(r.timeline)],
    ['Tone', list(r.brandTone)],
  ];
  const missing = Array.isArray(r.missingInfo) ? (r.missingInfo as string[]) : [];
  return (
    <Card className="space-y-3 p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-accent-hover">1 · Requirement</p>
      {r.summary ? <p className="text-sm text-slate-200">{String(r.summary)}</p> : null}
      <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[140px_1fr]">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-slate-500">{k}</dt>
              <dd className="text-slate-300">{v}</dd>
            </div>
          ))}
      </dl>
      {missing.length > 0 && (
        <p className="text-xs text-amber-300/90">
          <span className="font-medium">Not stated yet:</span> {missing.join(' · ')}
        </p>
      )}
    </Card>
  );
}

function CompetitorsCard({ p }: { p: Project }) {
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent-hover">2 · Competitor analysis</p>
        {p.live_search ? (
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">Live web search · cited</span>
        ) : (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">No live search — general landscape only</span>
        )}
      </div>
      {p.competitors.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {p.competitors.map((c, i) => (
            <div key={i} className="rounded-lg border border-surface-border bg-surface-raised/40 p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-slate-100">{c.name}</p>
                {c.website && (
                  <a href={c.website} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-accent-hover" aria-label="Open website">
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>
              {c.positioning && <p className="mt-1 text-xs text-slate-400">{c.positioning}</p>}
              {!!c.strengths?.length && <p className="mt-2 text-xs text-emerald-300/90">+ {c.strengths.join(' · ')}</p>}
              {!!c.weaknesses?.length && <p className="mt-1 text-xs text-red-300/90">− {c.weaknesses.join(' · ')}</p>}
            </div>
          ))}
        </div>
      )}
      {p.competitor_report && <Markdown>{p.competitor_report}</Markdown>}
      {p.sources.length > 0 && (
        <details className="text-xs text-slate-400">
          <summary className="cursor-pointer text-slate-300">Sources ({p.sources.length})</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            {p.sources.map((s, i) => (
              <li key={i}>
                <a href={s.url} target="_blank" rel="noreferrer" className="hover:text-accent-hover hover:underline">
                  {s.title}
                </a>{' '}
                <span className="text-slate-600">({s.kind})</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </Card>
  );
}

function ScriptFlow({ p, meta }: { p: Project; meta: Meta }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['research-project', p.id] });
  const [wantScript, setWantScript] = useState<boolean | null>(p.script_plan ? true : null);
  const [language, setLanguage] = useState(p.script_language || 'Tamil');
  const [scriptType, setScriptType] = useState(p.script_type || 'reel');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    setAnswers(Object.fromEntries(p.script_questions.map((q) => [q.id, q.answer || ''])));
  }, [p.script_questions]);

  const plan = useMutation({
    mutationFn: async () => api.post(`/research/studio/${p.id}/script-plan`, { language, scriptType }),
    onSuccess: refresh,
    onError: (err) => toast.error(errorText(err)),
  });
  const write = useMutation({
    mutationFn: async (fb?: string) => api.post(`/research/studio/${p.id}/script`, { answers, feedback: fb || undefined }),
    onSuccess: () => {
      setFeedback('');
      refresh();
    },
    onError: (err) => toast.error(errorText(err)),
  });

  if (p.status === 'competitors_ready' && !p.script_plan) {
    return (
      <Card className="space-y-4 border-accent/40 p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent-hover">3 · Script</p>
        {wantScript === null ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-100">Should I write the script for this client?</p>
            <div className="flex gap-2">
              <Button onClick={() => setWantScript(true)}>Yes, write it</Button>
              <Button variant="outline" onClick={() => setWantScript(false)}>
                Not now
              </Button>
            </div>
          </div>
        ) : wantScript === false ? (
          <button type="button" className="text-sm text-slate-400 underline" onClick={() => setWantScript(null)}>
            Changed your mind? Write a script for this client
          </button>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-slate-400">
                <span>Language</span>
                <select className={fieldCls} value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {meta.languages.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs text-slate-400">
                <span>What kind of script</span>
                <select className={fieldCls} value={scriptType} onChange={(e) => setScriptType(e.target.value)}>
                  {Object.entries(meta.scriptTypes).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Button onClick={() => plan.mutate()} disabled={plan.isPending}>
              {plan.isPending ? <Loader2 size={15} className="animate-spin" /> : <PenLine size={15} />} Plan the script & ask me questions
            </Button>
          </div>
        )}
        {p.error && <p className="text-xs text-red-400">{p.error}</p>}
      </Card>
    );
  }

  if (!p.script_plan) return null;

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-hover">3 · The script I'm going to write</p>
          <span className="text-[11px] text-slate-500">
            {p.script_language} · {meta.scriptTypes[p.script_type || ''] || p.script_type}
          </span>
        </div>
        <Markdown>{p.script_plan}</Markdown>
      </Card>

      <Card className="space-y-4 p-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent-hover">4 · A few questions before I write it</p>
        {p.script_questions.map((q, i) => (
          <div key={q.id} className="space-y-2">
            <p className="text-sm text-slate-100">
              {i + 1}. {q.question}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {q.options.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setAnswers((a) => ({ ...a, [q.id]: o }))}
                  className={clsx(
                    'rounded-full border px-2.5 py-1 text-xs',
                    answers[q.id] === o ? 'border-accent bg-accent/20 text-accent-hover' : 'border-surface-border text-slate-300 hover:bg-surface-raised'
                  )}
                >
                  {o}
                </button>
              ))}
            </div>
            <Input value={answers[q.id] || ''} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} placeholder="Or type your own answer" />
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => write.mutate(undefined)} disabled={write.isPending || p.status === 'writing'}>
            {p.status === 'writing' ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {p.script ? 'Rewrite with these answers' : 'Research & write the script'}
          </Button>
          {p.error && <p className="text-xs text-red-400">{p.error}</p>}
        </div>
      </Card>

      {p.script && (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <CheckCircle2 size={14} /> 5 · Script
            </p>
            <div className="flex gap-1">
              <Button variant="ghost" className="!px-2" title="Copy" onClick={() => navigator.clipboard.writeText(p.script!).then(() => toast.success('Script copied'))}>
                <Copy size={15} />
              </Button>
              <Button
                variant="ghost"
                className="!px-2"
                title="Download"
                onClick={() => {
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob([p.script!], { type: 'text/markdown' }));
                  a.download = `${p.title.replace(/[^\w஀-௿ -]+/g, '').slice(0, 60) || 'script'}.md`;
                  a.click();
                  URL.revokeObjectURL(a.href);
                }}
              >
                <Download size={15} />
              </Button>
            </div>
          </div>
          <Markdown>{p.script}</Markdown>
          <div className="flex gap-2 border-t border-surface-border pt-4">
            <Input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Want changes? e.g. “make the hook funnier, add the 10% offer”" />
            <Button variant="outline" onClick={() => write.mutate(feedback)} disabled={!feedback.trim() || write.isPending || p.status === 'writing'}>
              <RefreshCw size={14} /> Revise
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function ProjectDetail({ id, meta, onDeleted }: { id: string; meta: Meta; onDeleted: () => void }) {
  const { data } = useQuery<{ project: Project }>({
    queryKey: ['research-project', id],
    queryFn: async () => (await api.get(`/research/studio/${id}`)).data,
    refetchInterval: (q) => (['analyzing', 'writing'].includes(q.state.data?.project.status || '') ? 2500 : false),
  });
  const p = data?.project;
  if (!p) return <Card className="p-5 text-sm text-slate-400">Loading…</Card>;

  async function remove() {
    if (!(await confirmAction({ title: 'Delete brief', message: `Delete "${p!.title}"?`, danger: true }))) return;
    await api.delete(`/research/studio/${p!.id}`);
    onDeleted();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-slate-100">{p.title}</h2>
          <p className="text-xs text-slate-500">
            From {p.input_type === 'url' ? p.input_url : p.input_type === 'audio' ? 'an audio brief' : 'a text brief'} · {new Date(p.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
        <Button variant="ghost" className="!px-2 hover:!text-red-400" onClick={remove} title="Delete">
          <Trash2 size={15} />
        </Button>
      </div>

      {(p.status === 'analyzing' || p.status === 'writing') && (
        <Card className="flex items-center gap-3 p-4 text-sm text-slate-300">
          <Loader2 size={16} className="animate-spin text-accent-hover" /> {p.progress || 'Working…'}
        </Card>
      )}
      {p.status === 'failed' && (
        <Card className="flex items-start gap-2 p-4 text-sm text-red-300">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {p.error || 'The analysis failed.'}
        </Card>
      )}

      {p.input_type === 'audio' && p.input_text && (
        <details className="rounded-lg border border-surface-border px-4 py-3 text-sm text-slate-300">
          <summary className="cursor-pointer text-slate-200">Transcript of the audio</summary>
          <p className="mt-2 whitespace-pre-wrap">{p.input_text}</p>
        </details>
      )}
      {p.requirement && <RequirementCard r={p.requirement} />}
      {p.competitor_report && <CompetitorsCard p={p} />}
      {p.requirement && p.status !== 'analyzing' && p.status !== 'failed' && <ScriptFlow p={p} meta={meta} />}
    </div>
  );
}

// ---------------- Studio ----------------

export function ResearchStudio() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const { data: meta } = useQuery<Meta>({ queryKey: ['research-studio-meta'], queryFn: async () => (await api.get('/research/studio/meta')).data, staleTime: 5 * 60e3 });
  const { data, error } = useQuery<{ projects: ProjectSummary[] }>({
    queryKey: ['research-projects'],
    queryFn: async () => (await api.get('/research/studio')).data,
    refetchInterval: 10000,
  });
  const projects = data?.projects ?? [];
  useEffect(() => {
    if (!selected && projects[0]) setSelected(projects[0].id);
  }, [projects, selected]);

  if (error) return <Card className="p-5 text-sm text-slate-400">{errorText(error)}</Card>;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <div className="space-y-4">
        <NewBrief
          onCreated={(id) => {
            setSelected(id);
            qc.invalidateQueries({ queryKey: ['research-projects'] });
          }}
        />
        {meta && !meta.search.available && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            Live web search is off (Tavily key missing/invalid and Gemini search not on this plan). Competitors are only named from websites you paste.
          </p>
        )}
        <Card className="overflow-hidden !p-0">
          <p className="border-b border-surface-border px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Briefs</p>
          {projects.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No briefs yet.</p>
          ) : (
            projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelected(p.id)}
                className={clsx('flex w-full items-center gap-2 border-b border-surface-border px-4 py-2.5 text-left last:border-0', selected === p.id ? 'bg-accent/10' : 'hover:bg-surface-raised/50')}
              >
                {p.input_type === 'url' ? <Globe size={14} className="text-slate-500" /> : p.input_type === 'audio' ? <FileAudio size={14} className="text-slate-500" /> : <Type size={14} className="text-slate-500" />}
                <span className="min-w-0 flex-1 truncate text-sm text-slate-200">{p.title}</span>
                <span
                  className={clsx(
                    'shrink-0 rounded-full px-2 py-0.5 text-[10px]',
                    p.status === 'script_ready' ? 'bg-emerald-500/15 text-emerald-300' : p.status === 'failed' ? 'bg-red-500/15 text-red-300' : 'bg-accent/15 text-accent-hover'
                  )}
                >
                  {STATUS_LABEL[p.status]}
                </span>
              </button>
            ))
          )}
        </Card>
      </div>

      <div>
        {selected && meta ? (
          <ProjectDetail
            key={selected}
            id={selected}
            meta={meta}
            onDeleted={() => {
              setSelected(null);
              qc.invalidateQueries({ queryKey: ['research-projects'] });
            }}
          />
        ) : (
          <Card className="p-8 text-center text-sm text-slate-400">
            Give me a client brief — a voice note, their website, or a few lines of text. I'll work out what they need, analyse their competitors, and then write the script with you.
          </Card>
        )}
      </div>
    </div>
  );
}
