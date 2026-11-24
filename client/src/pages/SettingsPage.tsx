import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ServiceRateCardsSection } from '@/components/settings/ServiceRateCardsSection';
import { AssistantMemorySection } from '@/components/settings/AssistantMemorySection';
import { SystemHealthSection } from '@/components/settings/SystemHealthSection';
import { AutomationSwitchesSection } from '@/components/settings/AutomationSwitchesSection';
import { DEFAULT_WAKE_WORD } from '@/lib/voiceText';
import { getVoiceLanguage, setVoiceLanguage } from '@/lib/voicePrefs';
import type { VoiceLanguage } from '@/hooks/useGeminiLiveVoice';
import { DEFAULT_ACCENT, getStoredAccentColor, setStoredAccentColor, resetAccentColor } from '@/store/theme.store';

const ACCENT_PRESETS = ['#f97316', '#ef4444', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#eab308', '#14b8a6'];

// Whole-app theme color (spec follow-up: "not organization, for theme I
// want whole CRM color theme"). Applies live via CSS custom properties
// tailwind.config.js's accent/accent-hover are defined against — every
// bg-accent/text-accent-hover/border-accent utility across the entire
// app picks it up immediately, not just one component. Stored in
// localStorage (a per-browser preference, same mechanism the existing
// dark/light toggle already uses in Topbar.tsx), not per-organization —
// this is deliberately NOT the same thing as the org logo in Super
// Admin, which only ever affected the Sidebar's own square.
function ThemeColorSection() {
  const [color, setColor] = useState(getStoredAccentColor);

  function applyAndSave(hex: string) {
    setColor(hex);
    setStoredAccentColor(hex);
  }

  return (
    <Card>
      <h2 className="mb-1 text-sm font-semibold text-slate-200">Theme Color</h2>
      <p className="mb-3 text-xs text-slate-500">Changes the accent color used across the entire CRM — buttons, links, highlights.</p>
      <div className="flex flex-wrap items-center gap-2">
        {ACCENT_PRESETS.map((preset) => (
          <button
            key={preset}
            onClick={() => applyAndSave(preset)}
            title={preset}
            className="h-8 w-8 rounded-full border-2 transition-transform hover:scale-110"
            style={{ backgroundColor: preset, borderColor: color === preset ? '#fff' : 'transparent' }}
          />
        ))}
        <input
          type="color"
          value={color}
          onChange={(e) => applyAndSave(e.target.value)}
          className="h-8 w-10 cursor-pointer rounded border border-surface-border bg-transparent"
          title="Custom color"
        />
        {color !== DEFAULT_ACCENT && (
          <Button
            variant="outline"
            onClick={() => {
              setColor(DEFAULT_ACCENT);
              resetAccentColor();
            }}
          >
            Reset
          </Button>
        )}
      </div>
    </Card>
  );
}

// The name you call the AI assistant by ("Hey HFA, show me today's leads").
// Stored per user (users.wake_word) so each person can pick their own.
function VoiceAssistantSection() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [value, setValue] = useState(user?.wake_word || DEFAULT_WAKE_WORD);
  const [language, setLanguage] = useState<VoiceLanguage>(getVoiceLanguage);
  const save = useMutation({
    mutationFn: async (wakeWord: string) => (await api.patch('/auth/wake-word', { wakeWord })).data.user,
    onSuccess: (updated) => {
      if (user) setUser({ ...user, wake_word: updated.wake_word });
    },
  });
  const trimmed = value.trim();
  const unchanged = trimmed === (user?.wake_word || DEFAULT_WAKE_WORD);

  return (
    <Card>
      <h2 className="mb-1 text-sm font-semibold text-slate-200">Voice Assistant</h2>
      <p className="mb-3 text-xs text-slate-500">
        Turn on <span className="text-slate-300">Hands-free</span> in the assistant (bottom right), then say this name to
        start talking. You can also say it with a request, like “{trimmed || DEFAULT_WAKE_WORD}, show me today's leads”.
        Talk naturally in Tamil or English and interrupt any time. Say “போதும்” or “thanks, that's all” to finish.
      </p>
      <div className="flex items-center gap-2">
        <Input value={value} onChange={(e) => setValue(e.target.value)} maxLength={50} placeholder={DEFAULT_WAKE_WORD} />
        <Button onClick={() => save.mutate(trimmed)} disabled={trimmed.length < 2 || unchanged || save.isPending}>
          {save.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Tip: start with “Hey” (e.g. “Hey HFA”) so the assistant doesn't wake up every time the name comes up in conversation.
      </p>
      {save.isError && <p className="mt-2 text-xs text-red-400">Couldn't save the wake name. Please try again.</p>}

      <label className="mt-4 block text-xs font-medium text-slate-400" htmlFor="voice-language">
        Reply language
      </label>
      <select
        id="voice-language"
        value={language}
        onChange={(e) => {
          const next = e.target.value as VoiceLanguage;
          setLanguage(next);
          setVoiceLanguage(next);
        }}
        className="mt-1 w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
      >
        <option value="ta">தமிழ் — Tamil first, English business words (recommended)</option>
        <option value="en">English</option>
        <option value="auto">Auto — reply in whatever language I speak</option>
      </select>
      <p className="mt-1 text-xs text-slate-500">
        It understands Tamil, English and a mix of both either way. Saved on this device; you can also switch it from the
        voice screen.
      </p>
    </Card>
  );
}

export function SettingsPage() {
  const { user, setUser } = useAuthStore();
  const queryClient = useQueryClient();
  const [reportPhone, setReportPhone] = useState('');
  const [reportTime, setReportTime] = useState('18:00');

  const toggleEmailNotifications = useMutation({
    mutationFn: async (enabled: boolean) =>
      (await api.patch('/auth/notification-preferences', { emailNotificationsEnabled: enabled })).data,
    onSuccess: (data) => setUser(data.user),
  });

  const isAdmin = user?.role === 'super_admin' || user?.role === 'owner' || user?.role === 'admin';

  const { data: waSettings } = useQuery<{
    whatsappAutonomyMode: 'draft_and_approve' | 'fully_autonomous';
    quotationSendMode: 'manual_send' | 'auto_send';
    gstEnabled: boolean;
    gstPercentage: number;
    executiveReport: { phone: string | null; time: string; lastSentDate: string | null };
  }>({
    queryKey: ['workspace-settings'],
    queryFn: async () => (await api.get('/whatsapp-web/settings')).data,
    enabled: isAdmin,
  });

  const [gstPercentageInput, setGstPercentageInput] = useState('18');

  useEffect(() => {
    if (waSettings?.gstPercentage !== undefined) {
      setGstPercentageInput(String(waSettings.gstPercentage));
    }
  }, [waSettings?.gstPercentage]);

  useEffect(() => {
    if (waSettings?.executiveReport) {
      setReportPhone(waSettings.executiveReport.phone ?? '');
      setReportTime(waSettings.executiveReport.time ?? '18:00');
    }
  }, [waSettings?.executiveReport]);

  const updateAutonomy = useMutation({
    mutationFn: async (mode: 'draft_and_approve' | 'fully_autonomous') =>
      (await api.patch('/whatsapp-web/settings', { whatsappAutonomyMode: mode })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workspace-settings'] }),
  });

  const updateQuotationSendMode = useMutation({
    mutationFn: async (mode: 'manual_send' | 'auto_send') =>
      (await api.patch('/whatsapp-web/settings', { quotationSendMode: mode })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workspace-settings'] }),
  });

  const updateGstEnabled = useMutation({
    mutationFn: async (enabled: boolean) => (await api.patch('/whatsapp-web/settings', { gstEnabled: enabled })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workspace-settings'] }),
  });

  const updateGstPercentage = useMutation({
    mutationFn: async (percentage: number) =>
      (await api.patch('/whatsapp-web/settings', { gstPercentage: percentage })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workspace-settings'] }),
  });

  const updateExecutiveReport = useMutation({
    mutationFn: async () => {
      const digits = reportPhone.replace(/\D/g, '');
      return (
        await api.patch('/whatsapp-web/settings', {
          ...(digits ? { executiveReportPhone: digits } : {}),
          executiveReportTime: reportTime,
        })
      ).data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workspace-settings'] }),
  });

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

      <ThemeColorSection />

      <VoiceAssistantSection />
      <AssistantMemorySection />
      <SystemHealthSection />

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Notifications</h2>
        <label className="flex items-center gap-2 text-sm text-slate-400">
          <input
            type="checkbox"
            checked={user?.email_notifications_enabled ?? false}
            onChange={(e) => toggleEmailNotifications.mutate(e.target.checked)}
            className="rounded"
          />
          Email me when I get an in-app notification
        </label>
        <p className="mt-2 text-xs text-slate-500">
          In-app notifications (the bell icon) are always on. This only controls whether a copy is also emailed to
          you.
        </p>
      </Card>

      {isAdmin && <AutomationSwitchesSection />}

      {isAdmin && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">WhatsApp AI Autonomy</h2>
          <div className="space-y-2">
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input
                type="radio"
                name="autonomy"
                checked={(waSettings?.whatsappAutonomyMode ?? 'draft_and_approve') === 'draft_and_approve'}
                onChange={() => updateAutonomy.mutate('draft_and_approve')}
                className="mt-1"
              />
              <span>
                <span className="font-medium text-slate-200">Draft and approve</span> — every AI reply to a lead
                queues for your approval before sending. Recommended until you trust the AI's replies.
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input
                type="radio"
                name="autonomy"
                checked={waSettings?.whatsappAutonomyMode === 'fully_autonomous'}
                onChange={() => updateAutonomy.mutate('fully_autonomous')}
                className="mt-1"
              />
              <span>
                <span className="font-medium text-slate-200">Fully autonomous</span> — the AI sends replies to leads
                immediately, with no human in the loop.
              </span>
            </label>
          </div>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Quotation Sending</h2>
          <p className="mb-3 text-xs text-slate-500">
            Once a WhatsApp lead's requirement and budget are fully gathered, the AI automatically drafts a priced
            quotation PDF from Service Pricing below. This controls whether it sends straight to the lead or waits
            for your approval (CRM &rarr; WhatsApp &rarr; AI Drafts).
          </p>
          <div className="space-y-2">
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input
                type="radio"
                name="quotation-send-mode"
                checked={(waSettings?.quotationSendMode ?? 'manual_send') === 'manual_send'}
                onChange={() => updateQuotationSendMode.mutate('manual_send')}
                className="mt-1"
              />
              <span>
                <span className="font-medium text-slate-200">Manual send</span> — every generated quotation queues
                for your review and approval before it goes to the lead. Recommended until your Service Pricing is
                fully filled in.
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input
                type="radio"
                name="quotation-send-mode"
                checked={waSettings?.quotationSendMode === 'auto_send'}
                onChange={() => updateQuotationSendMode.mutate('auto_send')}
                className="mt-1"
              />
              <span>
                <span className="font-medium text-slate-200">Auto-send</span> — the quotation PDF is sent to the
                lead over WhatsApp immediately once it's generated, with no review.
              </span>
            </label>
          </div>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">GST</h2>
          <p className="mb-3 text-xs text-slate-500">
            Controls whether the AI-generated WhatsApp quotation PDF adds GST on top of the service prices below. When
            off, the quotation shows only the service total with no tax line.
          </p>
          <label className="mb-3 flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={waSettings?.gstEnabled ?? true}
              onChange={(e) => updateGstEnabled.mutate(e.target.checked)}
              className="rounded"
            />
            Add GST to generated quotations
          </label>
          <div className="flex items-end gap-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">GST percentage</label>
              <Input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={gstPercentageInput}
                onChange={(e) => setGstPercentageInput(e.target.value)}
                disabled={!(waSettings?.gstEnabled ?? true)}
                className="w-28"
              />
            </div>
            <Button
              onClick={() => updateGstPercentage.mutate(Number(gstPercentageInput))}
              disabled={
                !(waSettings?.gstEnabled ?? true) ||
                updateGstPercentage.isPending ||
                Number(gstPercentageInput) === waSettings?.gstPercentage
              }
            >
              {updateGstPercentage.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </Card>
      )}

      {isAdmin && <ServiceRateCardsSection />}

      {isAdmin && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Daily Executive Report</h2>
          <p className="mb-3 text-xs text-slate-500">
            A daily WhatsApp digest of Meta Ads leads, campaign spend, and salesperson performance, sent to the phone
            number below at the configured time. Requires a connected WhatsApp Web number marked as the automation
            default (CRM &rarr; WhatsApp tab).
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Recipient phone (digits, with country code)</label>
              <Input value={reportPhone} onChange={(e) => setReportPhone(e.target.value)} placeholder="919876543210" />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Send time (24h)</label>
              <Input type="time" value={reportTime} onChange={(e) => setReportTime(e.target.value)} />
            </div>
          </div>
          <Button className="mt-3" onClick={() => updateExecutiveReport.mutate()} disabled={updateExecutiveReport.isPending}>
            {updateExecutiveReport.isPending ? 'Saving…' : 'Save'}
          </Button>
          {updateExecutiveReport.isSuccess && <p className="mt-2 text-xs text-emerald-400">Saved.</p>}
          {waSettings?.executiveReport.lastSentDate && (
            <p className="mt-2 text-xs text-slate-500">Last sent: {waSettings.executiveReport.lastSentDate}</p>
          )}
        </Card>
      )}
    </div>
  );
}
