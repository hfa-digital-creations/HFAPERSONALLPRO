import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, DollarSign } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface RateCard {
  id: string;
  category: string;
  sub_service: string;
  description: string | null;
  price: string | null;
  price_type: 'fixed' | 'starting_at' | 'monthly';
  is_active: boolean;
  sort_order: number;
}

const PRICE_TYPE_LABEL: Record<RateCard['price_type'], string> = {
  fixed: 'Fixed',
  starting_at: 'Starting at',
  monthly: 'Per month',
};

// The AI quotation generator (quotationGenerator.service.js) only ever
// uses a row with is_active=true AND a non-null price — every row here
// starts with price blank on purpose (061_seed_service_rate_cards.sql),
// so nothing ships in a real quotation until someone fills in a real
// number here.
export function ServiceRateCardsSection() {
  const queryClient = useQueryClient();
  const [showAddForm, setShowAddForm] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [newSubService, setNewSubService] = useState('');
  const [newDescription, setNewDescription] = useState('');

  const { data, isLoading } = useQuery<{ rateCards: RateCard[] }>({
    queryKey: ['service-rate-cards'],
    queryFn: async () => (await api.get('/service-rate-cards')).data,
  });

  const updateCard = useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<{ price: number | null; price_type: RateCard['price_type']; is_active: boolean }>;
    }) => (await api.patch(`/service-rate-cards/${id}`, patch)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['service-rate-cards'] }),
  });

  const createCard = useMutation({
    mutationFn: async () =>
      (
        await api.post('/service-rate-cards', {
          category: newCategory,
          subService: newSubService,
          description: newDescription || undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['service-rate-cards'] });
      setNewCategory('');
      setNewSubService('');
      setNewDescription('');
      setShowAddForm(false);
    },
  });

  const deleteCard = useMutation({
    mutationFn: async (id: string) => api.delete(`/service-rate-cards/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['service-rate-cards'] }),
  });

  async function handleDelete(card: RateCard) {
    if (
      await confirmAction({
        title: 'Delete this service?',
        message: `"${card.sub_service}" will be removed from the price list. The AI will no longer be able to quote it.`,
      })
    ) {
      deleteCard.mutate(card.id);
    }
  }

  function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newCategory.trim() || !newSubService.trim()) return;
    createCard.mutate();
  }

  const cards = data?.rateCards ?? [];
  const categories = [...new Set(cards.map((c) => c.category))];
  const pricedCount = cards.filter((c) => c.is_active && c.price).length;

  return (
    <Card>
      <div className="mb-1 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <DollarSign size={15} /> Service Pricing
        </h2>
        <Button variant="outline" onClick={() => setShowAddForm((v) => !v)}>
          <Plus size={14} /> Add Service
        </Button>
      </div>
      <p className="mb-4 text-xs text-slate-500">
        The real rate card the WhatsApp AI quotes from — it only ever uses an active service with a price set here,
        and never invents one. {pricedCount} of {cards.length} services have a price set.
      </p>

      {showAddForm && (
        <form onSubmit={handleAddSubmit} className="mb-4 grid grid-cols-1 gap-2 rounded-lg border border-surface-border p-3 sm:grid-cols-3">
          <Input placeholder="Category (e.g. Website Development)" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} required />
          <Input placeholder="Sub-service (e.g. Portfolio Website)" value={newSubService} onChange={(e) => setNewSubService(e.target.value)} required />
          <Input placeholder="Description (optional)" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} />
          <Button type="submit" className="sm:col-span-3" disabled={createCard.isPending}>
            {createCard.isPending ? 'Adding…' : 'Add to Price List'}
          </Button>
        </form>
      )}

      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}

      <div className="space-y-5">
        {categories.map((category) => (
          <div key={category}>
            <p className="mb-2 text-xs font-semibold uppercase text-slate-500">{category}</p>
            <div className="space-y-1.5">
              {cards
                .filter((c) => c.category === category)
                .map((card) => (
                  <div
                    key={card.id}
                    className={`flex flex-wrap items-center gap-2 rounded-lg border border-surface-border px-3 py-2 ${
                      !card.is_active ? 'opacity-50' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={card.is_active}
                      onChange={(e) => updateCard.mutate({ id: card.id, patch: { is_active: e.target.checked } })}
                      className="cursor-pointer accent-accent"
                      title="Active — available for the AI to quote"
                    />
                    <div className="min-w-[180px] flex-1">
                      <p className="text-sm text-slate-200">{card.sub_service}</p>
                      {card.description && <p className="truncate text-xs text-slate-500" title={card.description}>{card.description}</p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-slate-500">₹</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        defaultValue={card.price ?? ''}
                        placeholder="Not set"
                        onBlur={(e) => {
                          const value = e.target.value === '' ? null : Number(e.target.value);
                          if (value !== (card.price ? Number(card.price) : null)) {
                            updateCard.mutate({ id: card.id, patch: { price: value } });
                          }
                        }}
                        className="w-28 rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                      />
                    </div>
                    <select
                      value={card.price_type}
                      onChange={(e) => updateCard.mutate({ id: card.id, patch: { price_type: e.target.value as RateCard['price_type'] } })}
                      className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100"
                    >
                      {(Object.keys(PRICE_TYPE_LABEL) as RateCard['price_type'][]).map((t) => (
                        <option key={t} value={t}>
                          {PRICE_TYPE_LABEL[t]}
                        </option>
                      ))}
                    </select>
                    <button onClick={() => handleDelete(card)} className="text-slate-500 hover:text-red-400">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
