import { type FormEvent, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { connectSocket } from '@/lib/socket';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { DataBackground } from '@/components/ui/DataBackground';
import { CustomCursor } from '@/components/ui/CustomCursor';

interface InvitePreview {
  email: string;
  name: string;
  role: string;
  project_name: string | null;
}

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);

  const { data, isLoading, isError, error: previewError } = useQuery<{ invite: InvitePreview }>({
    queryKey: ['invite-preview', token],
    queryFn: async () => (await api.get(`/auth/invites/${token}`)).data,
    enabled: !!token,
    retry: false,
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("Passwords don't match");
      return;
    }
    setLoading(true);
    try {
      const { data: result } = await api.post(`/auth/invites/${token}/accept`, { password });
      setSession(result.user, result.accessToken);
      connectSocket(result.accessToken);
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.error ?? 'Failed to accept invite');
    } finally {
      setLoading(false);
    }
  }

  const invite = data?.invite;

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 bg-background overflow-hidden">
      <DataBackground />
      <CustomCursor />

      <Card className="w-full max-w-md p-8 relative z-10 bg-surface-raised border border-surface-border">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 font-extrabold text-lg text-white shadow-[0_0_20px_rgba(249,115,22,0.4)]">
            H
          </div>
          <h1 className="text-xl font-bold text-slate-100 tracking-wide">Accept your invite</h1>
        </div>

        {!token && <p className="text-sm text-red-400">No invite token provided — use the link from your email.</p>}

        {token && isLoading && <p className="text-sm text-slate-500 text-center">Checking invite…</p>}

        {token && isError && (
          <p className="text-sm text-red-400 text-center">
            {(previewError as any)?.response?.data?.error ?? 'This invite is invalid or has expired.'}
          </p>
        )}

        {invite && (
          <>
            <p className="mb-4 text-center text-sm text-slate-400">
              {invite.name} · {invite.email}
              {invite.project_name && <> — joining <span className="text-slate-200">{invite.project_name}</span></>}
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Set a password</label>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Confirm password</label>
                <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} required />
              </div>

              {error && <p className="text-sm text-red-400">{error}</p>}

              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Setting up your account…' : 'Verify & Join'}
              </Button>
            </form>
          </>
        )}

        <p className="mt-4 text-center text-sm text-slate-500">
          Already have an account?{' '}
          <Link to="/login" className="text-accent-hover hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}
