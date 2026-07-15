import { useState } from 'react';
import { Users, DollarSign } from 'lucide-react';
import { ClientsPage } from '@/pages/ClientsPage';
import { DealsBoard } from '@/pages/DealsBoard';

export function CrmPage() {
  const [tab, setTab] = useState<'contacts' | 'deals'>('contacts');

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-slate-100">CRM</h1>

      <div className="flex gap-2 border-b border-surface-border">
        {(
          [
            { key: 'contacts', label: 'Contacts', icon: Users },
            { key: 'deals', label: 'Deals', icon: DollarSign },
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

      {tab === 'contacts' ? <ClientsPage /> : <DealsBoard />}
    </div>
  );
}
