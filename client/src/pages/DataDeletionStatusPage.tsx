import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Mail } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { DataBackground } from '@/components/ui/DataBackground';

interface StatusResult {
  found: boolean;
  accountsDeleted?: number;
  requestedAt?: string;
}

interface DataDeletionInfo {
  supportEmail: string;
}

export function DataDeletionStatusPage() {
  const { confirmationCode } = useParams<{ confirmationCode: string }>();
  const [status, setStatus] = useState<StatusResult | null>(null);
  const [supportEmail, setSupportEmail] = useState('support@hfadigital.in');

  useEffect(() => {
    api
      .get(`/webhooks/meta/data-deletion-status/${confirmationCode}`)
      .then(({ data }) => setStatus(data))
      .catch(() => setStatus({ found: false }));
    api
      .get('/webhooks/meta/data-deletion-info')
      .then(({ data }) => setSupportEmail(data.supportEmail))
      .catch(() => {});
  }, [confirmationCode]);

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background overflow-hidden p-4">
      <DataBackground />
      <Card className="relative z-10 w-full max-w-md bg-surface-raised border border-surface-border p-8 text-center">
        {status === null ? (
          <p className="text-sm text-slate-400">Checking status…</p>
        ) : status.found ? (
          <>
            <CheckCircle2 size={40} className="mx-auto mb-4 text-emerald-400" />
            <h1 className="text-xl font-bold text-slate-100">Data Deletion Request Received</h1>
            <p className="mt-2 text-sm text-slate-400">Your request has been successfully processed.</p>

            <div className="mt-5 rounded-lg border border-surface-border bg-surface px-4 py-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Confirmation Code</p>
              <p className="mt-1 break-all font-mono text-sm text-slate-200">{confirmationCode}</p>
            </div>

            <p className="mt-5 text-sm text-slate-300">
              {status.accountsDeleted && status.accountsDeleted > 0
                ? 'The associated Meta account and all its connected data (tokens, pages, ad accounts, campaigns) were permanently deleted.'
                : 'No connected account was found for this request — there was nothing to delete.'}
            </p>
            {status.requestedAt && (
              <p className="mt-1 text-xs text-slate-500">Requested {new Date(status.requestedAt).toUTCString()}</p>
            )}

            <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-500">
              <Mail size={13} />
              Questions? <a href={`mailto:${supportEmail}`} className="text-accent-hover hover:underline">{supportEmail}</a>
            </p>
          </>
        ) : (
          <>
            <XCircle size={40} className="mx-auto mb-4 text-red-400" />
            <h1 className="text-xl font-bold text-slate-100">Request Not Found</h1>
            <p className="mt-2 text-sm text-slate-400">
              No deletion request matches this confirmation code. If you believe this is an error, contact{' '}
              <a href={`mailto:${supportEmail}`} className="text-accent-hover hover:underline">
                {supportEmail}
              </a>
              .
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
