import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Megaphone, Image as ImageIcon, X } from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

interface Campaign {
  id: string;
  name: string;
  message_body: string;
  media_object_key: string | null;
  link_url: string | null;
  target_status: string | null;
  target_tags: string[];
  status: 'draft' | 'sending' | 'completed' | 'failed';
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  created_at: string;
}

const STATUS_STYLES: Record<Campaign['status'], string> = {
  draft: 'bg-slate-500/15 text-slate-400',
  sending: 'bg-accent/15 text-accent-hover',
  completed: 'bg-emerald-500/15 text-emerald-400',
  failed: 'bg-red-500/15 text-red-400',
};

const CLIENT_STATUSES = ['lead', 'active', 'paused', 'churned'];

function NewCampaignForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [targetStatus, setTargetStatus] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);

  const createCampaign = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('messageBody', messageBody);
      if (linkUrl.trim()) formData.append('linkUrl', linkUrl.trim());
      if (targetStatus) formData.append('targetStatus', targetStatus);
      const tags = tagsInput.split(',').map((t) => t.trim()).filter(Boolean);
      if (tags.length > 0) formData.append('targetTags', JSON.stringify(tags));
      if (mediaFile) formData.append('media', mediaFile);
      return (await api.post('/campaigns', formData, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      toast.success('Campaign created as a draft — review and send when ready.');
      onDone();
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'Failed to create campaign'),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !messageBody.trim()) return;
    createCampaign.mutate();
  }

  return (
    <Card>
      <h2 className="mb-3 text-sm font-semibold text-slate-200">New Campaign</h2>
      <form onSubmit={handleSubmit} className="space-y-3">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Campaign name (e.g. Diwali Offer)" />
        <textarea
          value={messageBody}
          onChange={(e) => setMessageBody(e.target.value)}
          placeholder="Message to send…"
          rows={4}
          className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="Link to include (optional)" type="url" />

        <div className="grid gap-3 sm:grid-cols-2">
          <select
            value={targetStatus}
            onChange={(e) => setTargetStatus(e.target.value)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
          >
            <option value="">Target: any client status</option>
            {CLIENT_STATUSES.map((s) => (
              <option key={s} value={s} className="capitalize">{s}</option>
            ))}
          </select>
          <Input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="Target tags, comma separated (optional)" />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-400 hover:text-slate-200">
          <ImageIcon size={16} />
          {mediaFile ? mediaFile.name : 'Attach image or video (optional)'}
          <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)} />
          {mediaFile && (
            <button type="button" onClick={() => setMediaFile(null)} className="text-slate-500 hover:text-red-400">
              <X size={14} />
            </button>
          )}
        </label>

        <div className="flex gap-2">
          <Button type="submit" disabled={createCampaign.isPending || !name.trim() || !messageBody.trim()}>
            {createCampaign.isPending ? 'Creating…' : 'Create Draft'}
          </Button>
          <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
}

export function CampaignsTab() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);

  const { data, isLoading } = useQuery<{ campaigns: Campaign[] }>({
    queryKey: ['campaigns'],
    queryFn: async () => (await api.get('/campaigns')).data,
    refetchInterval: 5000,
  });

  const sendCampaign = useMutation({
    mutationFn: async (id: string) => (await api.post(`/campaigns/${id}/send`)).data,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      toast.success(`Sent to ${result.sentCount}/${result.totalRecipients} recipient(s).${result.failedCount > 0 ? ` ${result.failedCount} failed.` : ''}`);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'Failed to send campaign'),
  });

  const campaigns = data?.campaigns ?? [];

  return (
    <div className="space-y-4">
      {!showForm ? (
        <Button onClick={() => setShowForm(true)}>
          <Megaphone size={14} /> New Campaign
        </Button>
      ) : (
        <NewCampaignForm onDone={() => setShowForm(false)} />
      )}

      {isLoading && <Card className="text-sm text-slate-500">Loading…</Card>}
      {!isLoading && campaigns.length === 0 && <Card className="text-sm text-slate-500">No campaigns yet.</Card>}

      {campaigns.map((c) => (
        <Card key={c.id}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-slate-100">{c.name}</p>
                <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${STATUS_STYLES[c.status]}`}>{c.status}</span>
              </div>
              <p className="mt-1 text-sm text-slate-400">{c.message_body}</p>
              <p className="mt-2 text-xs text-slate-500">
                Target: {c.target_status ? <span className="capitalize">{c.target_status}</span> : 'any status'}
                {c.target_tags.length > 0 ? ` · tags: ${c.target_tags.join(', ')}` : ''}
                {c.recipient_count > 0 ? ` · ${c.sent_count}/${c.recipient_count} sent${c.failed_count > 0 ? `, ${c.failed_count} failed` : ''}` : ''}
              </p>
            </div>
            {c.status === 'draft' && (
              <Button onClick={() => sendCampaign.mutate(c.id)} disabled={sendCampaign.isPending}>
                <Send size={14} /> {sendCampaign.isPending && sendCampaign.variables === c.id ? 'Sending…' : 'Send Now'}
              </Button>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}
