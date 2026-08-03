import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, IndianRupee, Facebook, MessageCircle, Bot } from 'lucide-react';
import { ClientsPage } from '@/pages/ClientsPage';
import { DealsBoard } from '@/pages/DealsBoard';
import { MetaAdsTab } from '@/components/crm/MetaAdsTab';
import { WhatsAppWebTab } from '@/components/crm/WhatsAppWebTab';
import { ConversionEngineTab } from '@/components/crm/ConversionEngineTab';

type CrmTab = 'contacts' | 'deals' | 'meta' | 'whatsapp-web' | 'conversion-engine';

export function CrmPage() {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<CrmTab>('contacts');

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested === 'deals' || requested === 'meta' || requested === 'whatsapp-web' || requested === 'conversion-engine') {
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
            // "WhatsApp" (not "WhatsApp Web") — whatsapp-web.js is the
            // only WhatsApp channel this app has now; "web" was an
            // implementation detail worth surfacing while the official
            // Cloud API channel still existed side by side, not anymore.
            { key: 'whatsapp-web', label: 'WhatsApp', icon: MessageCircle },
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
      ) : tab === 'whatsapp-web' ? (
        <WhatsAppWebTab />
      ) : (
        <ConversionEngineTab />
      )}
    </div>
  );
}
