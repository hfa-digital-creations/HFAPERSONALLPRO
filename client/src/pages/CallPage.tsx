import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { LiveCallScreen } from '@/components/salesCaller/LiveCallScreen';

interface PublicCall {
  agentName: string;
  organizationName: string | null;
  clientName: string | null;
  language: 'ta' | 'en' | 'auto';
}

/** The page a client opens from the call link — no login needed. */
export function CallPage() {
  const { token = '' } = useParams();
  const { data, isLoading, error } = useQuery<{ call: PublicCall }>({
    queryKey: ['public-call', token],
    queryFn: async () => (await api.get(`/sales-caller/public/${token}`)).data,
    retry: false,
  });
  const call = data?.call;
  const tamil = call?.language !== 'en';

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-surface-border bg-surface p-8">
        {isLoading ? (
          <p className="text-center text-sm text-slate-400">Loading…</p>
        ) : error || !call ? (
          <div className="text-center">
            <p className="text-lg font-semibold text-slate-100">Link expired</p>
            <p className="mt-2 text-sm text-slate-400">This call link is no longer valid. Please ask us for a new one.</p>
          </div>
        ) : (
          <>
            <LiveCallScreen
              callToken={token}
              agentName={call.agentName}
              organizationName={call.organizationName}
              subtitle={
                tamil
                  ? `${call.clientName ? `${call.clientName}, ` : ''}பேச கீழே உள்ள பச்சை button-ஐ அழுத்துங்க`
                  : `${call.clientName ? `Hi ${call.clientName} — ` : ''}tap the green button to talk`
              }
              showCaptions={false}
            />
            <p className="mt-8 text-center text-[11px] leading-relaxed text-slate-500">
              {tamil
                ? 'இது AI உதவியாளருடன் ஒரு voice call. உங்க microphone அனுமதி தேவை. தரத்துக்காக இந்த call (குரல் + எழுத்து) பதிவு செய்யப்பட்டு எங்க team-க்கு மட்டும் பகிரப்படும்.'
                : 'This is a voice call with an AI assistant. It needs your microphone. The call is recorded (audio and transcript) for quality and shared only with our team.'}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
