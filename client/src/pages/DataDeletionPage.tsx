import { useEffect, useState } from 'react';
import { ShieldCheck, Mail, Clock, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { DataBackground } from '@/components/ui/DataBackground';

interface DataDeletionInfo {
  supportEmail: string;
  privacyPolicyUrl: string | null;
}

const LAST_UPDATED = 'July 18, 2026';

const STEPS = [
  'Email the support address below from the address you want deleted.',
  'Include the words "Facebook Data Deletion Request" in the subject line.',
  'Include the name on your Facebook account.',
  'Include the email address registered with your account here.',
  'Your data will be deleted within 7 business days of a verified request.',
  'You will receive a confirmation email once deletion is complete.',
];

export function DataDeletionPage() {
  const [info, setInfo] = useState<DataDeletionInfo | null>(null);

  useEffect(() => {
    api
      .get('/webhooks/meta/data-deletion-info')
      .then(({ data }) => setInfo(data))
      .catch(() => setInfo({ supportEmail: 'support@hfadigital.in', privacyPolicyUrl: null }));
  }, []);

  return (
    <div className="relative min-h-screen bg-background overflow-hidden">
      <DataBackground />
      <div className="relative z-10 mx-auto max-w-2xl px-4 py-16">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 font-extrabold text-lg text-white shadow-[0_0_20px_rgba(249,115,22,0.4)]">
            H
          </div>
          <h1 className="text-2xl font-bold text-slate-100 tracking-wide">User Data Deletion Instructions</h1>
          <p className="mt-2 text-sm text-slate-400">
            If you connected your Facebook account to HFA OS via Facebook Login, you can request that we delete the
            data we hold from that connection at any time.
          </p>
        </div>

        <Card className="bg-surface-raised border border-surface-border">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck size={18} className="text-accent-hover" />
            <h2 className="text-sm font-semibold text-slate-200">How to Request Data Deletion</h2>
          </div>
          <ol className="space-y-3">
            {STEPS.map((step, i) => (
              <li key={i} className="flex gap-3 text-sm text-slate-300">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent-hover">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </Card>

        <Card className="mt-4 bg-surface-raised border border-surface-border">
          <div className="mb-2 flex items-center gap-2">
            <Mail size={18} className="text-accent-hover" />
            <h2 className="text-sm font-semibold text-slate-200">Contact</h2>
          </div>
          <p className="text-sm text-slate-300">
            Send your request to{' '}
            <a href={`mailto:${info?.supportEmail}`} className="text-accent-hover hover:underline">
              {info?.supportEmail || 'support@hfadigital.in'}
            </a>
            .
          </p>
        </Card>

        <Card className="mt-4 bg-surface-raised border border-surface-border">
          <div className="mb-2 flex items-center gap-2">
            <FileText size={18} className="text-accent-hover" />
            <h2 className="text-sm font-semibold text-slate-200">Privacy Statement</h2>
          </div>
          <p className="text-sm text-slate-300">
            We only use the Facebook data you authorize (page, ad account, and lead form access) to operate the CRM
            features you've connected — capturing and routing leads submitted through your own Lead Ad forms. We
            never sell or share this data with third parties. Deleting your connection removes the stored access
            token and all synced account/page/campaign metadata associated with it.
            {info?.privacyPolicyUrl && (
              <>
                {' '}
                Read our full{' '}
                <a
                  href={info.privacyPolicyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent-hover hover:underline"
                >
                  Privacy Policy
                </a>
                .
              </>
            )}
          </p>
        </Card>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <Clock size={13} />
          Last updated: {LAST_UPDATED}
        </div>
      </div>
    </div>
  );
}
