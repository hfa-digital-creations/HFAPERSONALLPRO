import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowLeft, Download, FileText, Loader2, Printer } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface CallDetail {
  id: string;
  mode: 'practice' | 'web_link';
  status: string;
  client_name: string | null;
  recording_key: string | null;
  recording_seconds: number | null;
  call_document: string | null;
  summary: string | null;
  created_at: string;
}

function download(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** One recorded AI sales call as a document: the recording + summary, key points and full transcript. */
export function CallRecordPage() {
  const { id = '' } = useParams();
  const { data, isLoading } = useQuery<{ call: CallDetail }>({
    queryKey: ['sales-call', id],
    queryFn: async () => (await api.get(`/sales-caller/calls/${id}`)).data,
    // The document is written a few seconds after the call ends.
    refetchInterval: (q) => (q.state.data?.call && !q.state.data.call.call_document && q.state.data.call.status !== 'scheduled' ? 4000 : false),
  });
  const call = data?.call;

  // <audio> can't send the login token, so fetch the recording as a blob.
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  useEffect(() => {
    if (!call?.recording_key) return;
    let url: string | null = null;
    api
      .get(`/sales-caller/calls/${id}/recording`, { responseType: 'blob' })
      .then((res) => {
        setAudioBlob(res.data);
        url = URL.createObjectURL(res.data);
        setAudioUrl(url);
      })
      .catch(() => setAudioUrl(null));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [call?.recording_key, id]);

  const who = call?.mode === 'practice' ? 'practice' : (call?.client_name || 'client').replace(/[^\w-]+/g, '-');
  const date = call ? new Date(call.created_at).toISOString().slice(0, 10) : '';

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to="/sales-caller?tab=records" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-200">
          <ArrowLeft size={15} /> Call records
        </Link>
        <div className="flex flex-wrap gap-2">
          {audioBlob && (
            <Button variant="outline" onClick={() => download(`sales-call-${who}-${date}.wav`, audioBlob)}>
              <Download size={14} /> Recording
            </Button>
          )}
          {call?.call_document && (
            <>
              <Button variant="outline" onClick={() => download(`sales-call-${who}-${date}.md`, new Blob([call.call_document!], { type: 'text/markdown' }))}>
                <FileText size={14} /> Document
              </Button>
              <Button variant="outline" onClick={() => window.print()}>
                <Printer size={14} /> Print / PDF
              </Button>
            </>
          )}
        </div>
      </div>

      {isLoading || !call ? (
        <Card className="p-6 text-sm text-slate-400">Loading…</Card>
      ) : (
        <>
          {call.recording_key && (
            <Card className="space-y-2 p-4 print:hidden">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Call recording{call.recording_seconds ? ` · ${Math.floor(call.recording_seconds / 60)}:${String(call.recording_seconds % 60).padStart(2, '0')}` : ''}
              </p>
              {audioUrl ? (
                <audio controls src={audioUrl} className="w-full" preload="metadata" />
              ) : (
                <p className="flex items-center gap-2 text-sm text-slate-400">
                  <Loader2 size={14} className="animate-spin" /> Loading recording…
                </p>
              )}
            </Card>
          )}
          <Card className="p-6 print:border-0 print:bg-white print:p-0 print:text-black">
            {call.call_document ? (
              <div className="prose-doc print:text-black">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{call.call_document}</ReactMarkdown>
              </div>
            ) : call.status === 'completed' ? (
              <p className="text-sm text-slate-400">No conversation took place on this call, so there's no document.</p>
            ) : (
              <p className="flex items-center gap-2 text-sm text-slate-400">
                <Loader2 size={14} className="animate-spin" /> The call document is being prepared…
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
