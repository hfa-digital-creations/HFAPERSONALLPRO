import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Asset {
  id: string;
  asset_tag: string;
  category: string;
  name: string;
  serial_number: string | null;
  status: 'available' | 'assigned' | 'maintenance' | 'retired';
  current_allocation_id: string | null;
  current_employee_id: string | null;
  current_employee_name: string | null;
}

interface EmployeeOption {
  id: string;
  name: string;
}

const CATEGORIES = [
  'laptop', 'desktop', 'mobile', 'sim', 'monitor', 'keyboard', 'mouse',
  'access_card', 'id_card', 'software_license', 'vehicle', 'other',
] as const;

function useAssets() {
  return useQuery<{ assets: Asset[] }>({
    queryKey: ['hr-assets'],
    queryFn: async () => (await api.get('/hr/assets')).data,
  });
}

export function AssetsTab() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useAssets();
  const { data: employees } = useQuery<{ employees: EmployeeOption[] }>({
    queryKey: ['employees'],
    queryFn: async () => (await api.get('/hr/employees')).data,
  });

  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('laptop');
  const [name, setName] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [assignTargets, setAssignTargets] = useState<Record<string, string>>({});

  const createAsset = useMutation({
    mutationFn: async () => (await api.post('/hr/assets', { category, name, serialNumber: serialNumber || undefined })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-assets'] });
      setName('');
      setSerialNumber('');
    },
  });

  const assignAsset = useMutation({
    mutationFn: async ({ assetId, employeeId }: { assetId: string; employeeId: string }) =>
      api.post(`/hr/assets/${assetId}/assign`, { employeeId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-assets'] });
      queryClient.invalidateQueries({ queryKey: ['hr-employee-assets'] });
    },
  });

  const returnAsset = useMutation({
    mutationFn: async ({ allocationId, returnCondition }: { allocationId: string; returnCondition?: string }) =>
      api.patch(`/hr/asset-allocations/${allocationId}/return`, { returnCondition }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-assets'] });
      queryClient.invalidateQueries({ queryKey: ['hr-employee-assets'] });
    },
  });

  async function handleReturn(asset: Asset) {
    if (!asset.current_allocation_id) return;
    if (
      await confirmAction({
        title: 'Return asset?',
        message: `"${asset.name}" (${asset.asset_tag}) will be marked returned and available for reassignment.`,
        confirmLabel: 'Return',
      })
    ) {
      returnAsset.mutate({ allocationId: asset.current_allocation_id });
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    createAsset.mutate();
  }

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace('_', ' ')}
              </option>
            ))}
          </select>
          <Input placeholder="Asset name (e.g. MacBook Pro 14)" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input placeholder="Serial number" value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
          <Button type="submit" disabled={createAsset.isPending}>
            Add Asset
          </Button>
        </form>
      </Card>

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Tag</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Assigned To</th>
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
            {!isLoading && data?.assets.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={6}>
                  No assets yet.
                </td>
              </tr>
            )}
            {data?.assets.map((a) => (
              <tr key={a.id} className="border-b border-surface-border last:border-0">
                <td className="px-4 py-3 text-slate-500">{a.asset_tag}</td>
                <td className="px-4 py-3 text-slate-200">{a.name}</td>
                <td className="px-4 py-3 text-slate-400">{a.category.replace('_', ' ')}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2 py-1 text-xs ${
                      a.status === 'available'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : a.status === 'assigned'
                          ? 'bg-accent/15 text-accent-hover'
                          : a.status === 'maintenance'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-surface-border text-slate-400'
                    }`}
                  >
                    {a.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-400">{a.current_employee_name || '—'}</td>
                <td className="px-4 py-3">
                  {a.status === 'available' && (
                    <div className="flex items-center gap-2">
                      <select
                        value={assignTargets[a.id] || ''}
                        onChange={(e) => setAssignTargets((t) => ({ ...t, [a.id]: e.target.value }))}
                        className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1 text-xs text-slate-100"
                      >
                        <option value="">Assign to…</option>
                        {employees?.employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => assignTargets[a.id] && assignAsset.mutate({ assetId: a.id, employeeId: assignTargets[a.id] })}
                        disabled={!assignTargets[a.id]}
                        className="text-xs text-accent-hover hover:underline disabled:opacity-40"
                      >
                        Assign
                      </button>
                    </div>
                  )}
                  {a.status === 'assigned' && (
                    <button onClick={() => handleReturn(a)} className="flex items-center gap-1 text-xs text-amber-400 hover:underline">
                      <Trash2 size={12} /> Return
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
