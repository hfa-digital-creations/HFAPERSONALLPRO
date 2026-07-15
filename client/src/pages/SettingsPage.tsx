import { type FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Save, Check, Mic } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export function SettingsPage() {
  const { user, setUser } = useAuthStore();
  const [wakeWord, setWakeWord] = useState(user?.wake_word || 'Hi Dude');
  const [saved, setSaved] = useState(false);

  const updateWakeWord = useMutation({
    mutationFn: async () => (await api.patch('/auth/wake-word', { wakeWord })).data,
    onSuccess: ({ user: updated }) => {
      setUser(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!wakeWord.trim()) return;
    updateWakeWord.mutate();
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Settings</h1>
        <p className="text-sm text-slate-500">Account and assistant preferences.</p>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Account</h2>
        <div className="space-y-2 text-sm">
          <p className="text-slate-400">
            Name: <span className="text-slate-200">{user?.name}</span>
          </p>
          <p className="text-slate-400">
            Email: <span className="text-slate-200">{user?.email}</span>
          </p>
          <p className="text-slate-400">
            Role: <span className="text-slate-200 capitalize">{user?.role}</span>
          </p>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex items-center gap-2">
          <Mic size={16} className="text-accent-hover" />
          <h2 className="text-sm font-semibold text-slate-200">Voice Assistant Wake Word</h2>
        </div>
        <p className="mb-4 text-xs text-slate-500">
          Say this phrase to activate the assistant hands-free from the AI Assistant page (enable "Wake word
          listening" there). Detection runs entirely through the local whisper.cpp transcription — no cloud
          speech recognition involved. Keep it distinctive enough that ordinary conversation won't trigger it
          by accident.
        </p>
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <Input
            value={wakeWord}
            onChange={(e) => setWakeWord(e.target.value)}
            placeholder="e.g. Hi Dude"
            maxLength={50}
            className="max-w-xs"
          />
          <Button type="submit" disabled={updateWakeWord.isPending || !wakeWord.trim()}>
            {saved ? <Check size={16} /> : <Save size={16} />}
            {saved ? 'Saved' : updateWakeWord.isPending ? 'Saving…' : 'Save'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
