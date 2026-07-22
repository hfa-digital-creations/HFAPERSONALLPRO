import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, IndianRupee, Facebook, MessageCircle, Smartphone, Bot } from 'lucide-react';
import { ClientsPage } from '@/pages/ClientsPage';
import { DealsBoard } from '@/pages/DealsBoard';
import { MetaAdsTab } from '@/components/crm/MetaAdsTab';
import { WhatsAppTab } from '@/components/crm/WhatsAppTab';
import { WhatsAppWebTab } from '@/components/crm/WhatsAppWebTab';
import { ConversionEngineTab } from '@/components/crm/ConversionEngineTab';

type CrmTab = 'contacts' | 'deals' | 'meta' | 'whatsapp' | 'whatsapp-web' | 'conversion-engine';

export function CrmPage() {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<CrmTab>('contacts');

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested === 'meta' || requested === 'whatsapp' || requested === 'whatsapp-web' || requested === 'conversion-engine') {
      setTab(requested);
    }
  }, [searchParams]);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-slate-100">CRM</h1>

      <div className="flex gap-2 border-b border-surface-border">
        {(
          [
            { key: 'contacts', label: 'Contacts', icon: Users },
            { key: 'deals', label: 'Deals', icon: IndianRupee },
            { key: 'meta', label: 'Meta Ads', icon: Facebook },
            { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
            { key: 'whatsapp-web', label: 'WhatsApp Web', icon: Smartphone },
            { key: 'conversion-engine', label: 'Conversion Engine', icon: Bot },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 border-b-2 px-4 py-2 text-sm ${
              tab === key ? 'border-accent text-slate-100' : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'contacts' ? (
        <ClientsPage />
      ) : tab === 'deals' ? (
        <DealsBoard />
      ) : tab === 'meta' ? (
        <MetaAdsTab />
      ) : tab === 'whatsapp' ? (
        <WhatsAppTab />
      ) : tab === 'whatsapp-web' ? (
        <WhatsAppWebTab />
      ) : (
        <ConversionEngineTab />
      )}
    </div>
  );
}
