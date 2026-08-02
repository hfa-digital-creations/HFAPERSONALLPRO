import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Wallet, TrendingDown, TrendingUp } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { StatCard } from '@/components/dashboard/StatCard';

interface Expense {
  id: string;
  category: string;
  description: string;
  amount: string;
  spent_on: string;
}

interface FinanceSummary {
  revenue: number;
  expenses: number;
  profit: number;
  monthlyRevenue: { month: string; total: string }[];
  monthlyExpenses: { month: string; total: string }[];
  expensesByCategory: { category: string; total: string }[];
}

const CATEGORIES = ['salary', 'software', 'marketing', 'rent', 'equipment', 'travel', 'other'] as const;

function money(value: number | string) {
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

export function FinancePage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('other');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data: summary } = useQuery<FinanceSummary>({
    queryKey: ['finance-summary'],
    queryFn: async () => (await api.get('/finance/summary')).data,
  });

  const { data: expensesData, isLoading } = useQuery<{ expenses: Expense[] }>({
    queryKey: ['expenses'],
    queryFn: async () => (await api.get('/finance/expenses')).data,
  });

  const createExpense = useMutation({
    mutationFn: async () =>
      (await api.post('/finance/expenses', { description, amount: Number(amount), category })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
      setDescription('');
      setAmount('');
      setShowForm(false);
    },
  });

  const deleteExpense = useMutation({
    mutationFn: async (id: string) => api.delete(`/finance/expenses/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
    },
  });

  const bulkDeleteExpenses = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/finance/expenses/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
      setSelectedIds(new Set());
    },
  });

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) =>
      expensesData && prev.size === expensesData.expenses.length ? new Set() : new Set(expensesData?.expenses.map((e) => e.id))
    );
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} expense${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteExpenses.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!description.trim() || !amount) return;
    createExpense.mutate();
  }

  const chartData = (summary?.expensesByCategory || []).map((c) => ({
    category: c.category,
    total: Number(c.total),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Finance</h1>
        <p className="text-sm text-slate-500">Revenue, expenses, and profit — all from real payments and expense entries.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Revenue" value={money(summary?.revenue ?? 0)} icon={TrendingUp} />
        <StatCard label="Expenses" value={money(summary?.expenses ?? 0)} icon={TrendingDown} />
        <StatCard label="Profit" value={money(summary?.profit ?? 0)} icon={Wallet} />
      </div>

      {chartData.length > 0 && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Expenses by category</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-chart-grid)" />
              <XAxis dataKey="category" stroke="#64748b" fontSize={12} />
              <YAxis stroke="#64748b" fontSize={12} />
              <Tooltip contentStyle={{ background: 'var(--color-chart-tooltip-bg)', border: '1px solid var(--color-chart-tooltip-border)', borderRadius: 8 }} />
              <Bar dataKey="total" fill="#f97316" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="text-sm font-semibold text-slate-200">Expenses</h2>
        <Button onClick={() => setShowForm((v) => !v)} className="w-full sm:w-auto">
          <Plus size={16} /> New Expense
        </Button>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input
              placeholder="Description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="sm:col-span-2"
              required
            />
            <Input
              type="number"
              placeholder="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as typeof category)}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 capitalize focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <Button type="submit" className="sm:col-span-4" disabled={createExpense.isPending}>
              {createExpense.isPending ? 'Saving…' : 'Save Expense'}
            </Button>
          </form>
        </Card>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} expense{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteExpenses.isPending}>
              <Trash2 size={14} /> {bulkDeleteExpenses.isPending ? 'Deleting…' : 'Delete Selected'}
            </Button>
          </div>
        </div>
      )}

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  checked={!!expensesData && expensesData.expenses.length > 0 && selectedIds.size === expensesData.expenses.length}
                  onChange={toggleSelectAll}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all expenses"
                />
              </th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={6}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && expensesData?.expenses.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={6}>
                  No expenses recorded yet.
                </td>
              </tr>
            )}
            {expensesData?.expenses.map((e) => (
              <tr key={e.id} className={`border-b border-surface-border last:border-0 ${selectedIds.has(e.id) ? 'bg-accent/5' : ''}`}>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(e.id)}
                    onChange={() => toggleSelected(e.id)}
                    className="cursor-pointer accent-accent"
                    aria-label={`Select ${e.description}`}
                  />
                </td>
                <td className="px-4 py-3 text-slate-200">{e.description}</td>
                <td className="px-4 py-3 capitalize text-slate-400">{e.category}</td>
                <td className="px-4 py-3 text-slate-300">{money(e.amount)}</td>
                <td className="px-4 py-3 text-slate-400">{new Date(e.spent_on).toLocaleDateString('en-IN')}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={async () => {
                      if (await confirmAction({ title: 'Delete expense?', message: `"${e.description}" (${money(e.amount)}) will move to Trash and can be restored within 30 days, after which it's permanently deleted.` })) {
                        deleteExpense.mutate(e.id);
                      }
                    }}
                    className="text-slate-500 hover:text-red-400"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
