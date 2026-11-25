import { type FormEvent, useEffect, useState } from 'react';
import { useUrlTab } from '@/lib/useUrlTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Download, FileText, Receipt, Trash2, Eye, ExternalLink, X } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile, fetchPdfBlobUrl } from '@/lib/download';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { LineItemsEditor, type LineItem } from '@/components/documents/LineItemsEditor';
import { confirmAction } from '@/store/confirm.store';

interface Client {
  id: string;
  name: string;
}

interface Proposal {
  id: string;
  title: string;
  client_name: string | null;
  total_amount: string;
  status: 'draft' | 'sent' | 'accepted' | 'rejected';
  pdf_path: string | null;
  docx_path: string | null;
  created_at: string;
}

interface Invoice {
  id: string;
  invoice_number: string;
  client_name: string | null;
  total_amount: string;
  status: 'unpaid' | 'paid' | 'overdue' | 'cancelled';
  pdf_path: string | null;
  due_date: string | null;
  created_at: string;
}

const PROPOSAL_STATUS_STYLES: Record<Proposal['status'], string> = {
  draft: 'bg-slate-500/15 text-slate-400',
  sent: 'bg-amber-500/15 text-amber-400',
  accepted: 'bg-emerald-500/15 text-emerald-400',
  rejected: 'bg-red-500/15 text-red-400',
};

const INVOICE_STATUS_STYLES: Record<Invoice['status'], string> = {
  unpaid: 'bg-amber-500/15 text-amber-400',
  paid: 'bg-emerald-500/15 text-emerald-400',
  overdue: 'bg-red-500/15 text-red-400',
  cancelled: 'bg-slate-500/15 text-slate-400',
};

function money(value: string | number) {
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

interface PreviewTarget {
  title: string;
  pdfUrl: string;
  pdfFilename: string;
  docxUrl?: string;
  docxFilename?: string;
}

function DocumentPreviewModal({
  target,
  onClose,
  onDownloadError,
}: {
  target: PreviewTarget | null;
  onClose: () => void;
  onDownloadError: (msg: string) => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setBlobUrl(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);
    setBlobUrl(null);

    fetchPdfBlobUrl(target.pdfUrl)
      .then((url) => {
        if (cancelled) {
          window.URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load PDF preview. The file may not exist in storage.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) window.URL.revokeObjectURL(createdUrl);
    };
  }, [target]);

  if (!target) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-surface-border bg-surface-raised shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-surface-border px-5 py-4">
          <h3 className="truncate text-base font-semibold text-slate-100">{target.title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-surface hover:text-slate-100"
            aria-label="Close document preview"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-hidden bg-surface p-4">
          {loading ? (
            <div className="flex h-[65vh] items-center justify-center text-sm text-slate-400">
              Loading PDF preview…
            </div>
          ) : error ? (
            <div className="flex h-[65vh] items-center justify-center text-sm text-red-400">{error}</div>
          ) : blobUrl ? (
            <iframe src={blobUrl} title={target.title} className="h-[65vh] w-full rounded border border-surface-border bg-white" />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-border px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {blobUrl && (
              <Button variant="outline" onClick={() => window.open(blobUrl, '_blank', 'noopener,noreferrer')}>
                <ExternalLink size={14} /> Open in New Tab
              </Button>
            )}
            <Button
              onClick={() =>
                downloadFile(target.pdfUrl, target.pdfFilename).catch(() =>
                  onDownloadError(`Failed to download ${target.pdfFilename}.`)
                )
              }
            >
              <Download size={14} /> Download PDF
            </Button>
            {target.docxUrl && target.docxFilename && (
              <Button
                variant="outline"
                onClick={() =>
                  downloadFile(target.docxUrl!, target.docxFilename!).catch(() =>
                    onDownloadError(`Failed to download ${target.docxFilename}.`)
                  )
                }
              >
                <Download size={14} /> Download DOCX
              </Button>
            )}
          </div>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

function useClients() {
  return useQuery<{ clients: Client[] }>({
    queryKey: ['clients'],
    queryFn: async () => (await api.get('/clients')).data,
  });
}

function ProposalsTab() {
  const queryClient = useQueryClient();
  const { data: clientsData } = useClients();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [clientId, setClientId] = useState('');
  const [taxRate, setTaxRate] = useState(18);
  const [items, setItems] = useState<LineItem[]>([{ description: '', quantity: 1, unitPrice: 0 }]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ proposals: Proposal[] }>({
    queryKey: ['proposals'],
    queryFn: async () => (await api.get('/proposals')).data,
  });

  const createProposal = useMutation({
    mutationFn: async () =>
      (
        await api.post('/proposals', {
          title,
          clientId: clientId || undefined,
          taxRate,
          items: items.filter((i) => i.description.trim()),
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['proposals'] });
      setTitle('');
      setClientId('');
      setItems([{ description: '', quantity: 1, unitPrice: 0 }]);
      setShowForm(false);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || items.every((i) => !i.description.trim())) return;
    createProposal.mutate();
  }

  const convertToInvoice = useMutation({
    mutationFn: async (proposalId: string) => (await api.post(`/proposals/${proposalId}/convert-to-invoice`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['proposals'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
  });

  const deleteProposal = useMutation({
    mutationFn: async (proposalId: string) => (await api.delete(`/proposals/${proposalId}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['proposals'] }),
  });

  const bulkDeleteProposals = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/proposals/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['proposals'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteProposal(proposal: Proposal) {
    if (
      !(await confirmAction({
        title: 'Delete proposal?',
        message: `"${proposal.title}" will move to Trash and can be restored within 30 days, after which it's permanently deleted.`,
      }))
    )
      return;
    deleteProposal.mutate(proposal.id);
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => (data && prev.size === data.proposals.length ? new Set() : new Set(data?.proposals.map((p) => p.id))));
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} proposal${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteProposals.mutate(ids);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Quotations generated as PDF + DOCX, ready to send.</p>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New Proposal
        </Button>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input
                placeholder="Title (e.g. Ecommerce Website)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="sm:col-span-2"
                required
              />
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="">No client linked</option>
                {clientsData?.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <LineItemsEditor items={items} onChange={setItems} />

            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-400">Tax rate %</label>
              <Input
                type="number"
                min={0}
                max={100}
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
                className="w-24"
              />
            </div>

            <Button type="submit" disabled={createProposal.isPending}>
              {createProposal.isPending ? 'Generating…' : 'Generate Proposal'}
            </Button>
          </form>
        </Card>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} proposal{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteProposals.isPending}>
              <Trash2 size={14} /> {bulkDeleteProposals.isPending ? 'Deleting…' : 'Delete Selected'}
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
                  checked={!!data && data.proposals.length > 0 && selectedIds.size === data.proposals.length}
                  onChange={toggleSelectAll}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all proposals"
                />
              </th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Files</th>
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
            {!isLoading && data?.proposals.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={6}>
                  No proposals yet.
                </td>
              </tr>
            )}
            {data?.proposals.map((p) => (
              <tr key={p.id} className={`border-b border-surface-border last:border-0 ${selectedIds.has(p.id) ? 'bg-accent/5' : ''}`}>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(p.id)}
                    onChange={() => toggleSelected(p.id)}
                    className="cursor-pointer accent-accent"
                    aria-label={`Select ${p.title}`}
                  />
                </td>
                <td className="px-4 py-3 text-slate-200">{p.title}</td>
                <td className="px-4 py-3 text-slate-400">{p.client_name || '—'}</td>
                <td className="px-4 py-3 text-slate-300">{money(p.total_amount)}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-1 text-xs ${PROPOSAL_STATUS_STYLES[p.status]}`}>
                    {p.status}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {p.pdf_path && (
                      <button
                        onClick={() => {
                          setDownloadError(null);
                          setPreviewTarget({
                            title: p.title,
                            pdfUrl: `/proposals/${p.id}/download/pdf`,
                            pdfFilename: `${p.title}.pdf`,
                            docxUrl: p.docx_path ? `/proposals/${p.id}/download/docx` : undefined,
                            docxFilename: p.docx_path ? `${p.title}.docx` : undefined,
                          });
                        }}
                        className="flex items-center gap-1 text-xs text-slate-200 hover:text-accent-hover hover:underline"
                      >
                        <Eye size={12} /> View
                      </button>
                    )}
                    {p.pdf_path && (
                      <button
                        onClick={() => {
                          setDownloadError(null);
                          downloadFile(`/proposals/${p.id}/download/pdf`, `${p.title}.pdf`).catch(() =>
                            setDownloadError(`Failed to download "${p.title}.pdf".`)
                          );
                        }}
                        className="flex items-center gap-1 text-xs text-accent-hover hover:underline"
                      >
                        <Download size={12} /> PDF
                      </button>
                    )}
                    {p.docx_path && (
                      <button
                        onClick={() => {
                          setDownloadError(null);
                          downloadFile(`/proposals/${p.id}/download/docx`, `${p.title}.docx`).catch(() =>
                            setDownloadError(`Failed to download "${p.title}.docx".`)
                          );
                        }}
                        className="flex items-center gap-1 text-xs text-accent-hover hover:underline"
                      >
                        <Download size={12} /> DOCX
                      </button>
                    )}
                    {p.status !== 'rejected' && (
                      <button
                        onClick={() => convertToInvoice.mutate(p.id)}
                        disabled={convertToInvoice.isPending && convertToInvoice.variables === p.id}
                        className="flex items-center gap-1 text-xs text-accent-hover hover:underline disabled:opacity-50"
                      >
                        <Receipt size={12} />
                        {convertToInvoice.isPending && convertToInvoice.variables === p.id
                          ? 'Converting…'
                          : 'Convert to Invoice'}
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteProposal(p)}
                      disabled={deleteProposal.isPending && deleteProposal.variables === p.id}
                      className="flex items-center gap-1 text-xs text-red-400 hover:underline disabled:opacity-50"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {downloadError && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {downloadError}
        </div>
      )}

      <DocumentPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        onDownloadError={setDownloadError}
      />
    </div>
  );
}

function InvoicesTab() {
  const queryClient = useQueryClient();
  const { data: clientsData } = useClients();
  const [showForm, setShowForm] = useState(false);
  const [clientId, setClientId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [taxRate, setTaxRate] = useState(18);
  const [items, setItems] = useState<LineItem[]>([{ description: '', quantity: 1, unitPrice: 0 }]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ invoices: Invoice[] }>({
    queryKey: ['invoices'],
    queryFn: async () => (await api.get('/invoices')).data,
  });

  const createInvoice = useMutation({
    mutationFn: async () =>
      (
        await api.post('/invoices', {
          clientId: clientId || undefined,
          taxRate,
          dueDate: dueDate || undefined,
          items: items.filter((i) => i.description.trim()),
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      setClientId('');
      setDueDate('');
      setItems([{ description: '', quantity: 1, unitPrice: 0 }]);
      setShowForm(false);
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Invoice['status'] }) =>
      (await api.patch(`/invoices/${id}/status`, { status })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['invoices'] }),
  });

  const deleteInvoice = useMutation({
    mutationFn: async (invoiceId: string) => (await api.delete(`/invoices/${invoiceId}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['invoices'] }),
  });

  const bulkDeleteInvoices = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/invoices/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteInvoice(invoice: Invoice) {
    if (
      !(await confirmAction({
        title: 'Delete invoice?',
        message: `"${invoice.invoice_number}" will move to Trash and can be restored within 30 days, after which it's permanently deleted.`,
      }))
    )
      return;
    deleteInvoice.mutate(invoice.id);
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => (data && prev.size === data.invoices.length ? new Set() : new Set(data?.invoices.map((i) => i.id))));
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} invoice${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteInvoices.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (items.every((i) => !i.description.trim())) return;
    createInvoice.mutate();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Invoices are numbered automatically and tracked in Finance.</p>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New Invoice
        </Button>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="">No client linked</option>
                {clientsData?.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-400">Tax %</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value))}
                  className="w-24"
                />
              </div>
            </div>

            <LineItemsEditor items={items} onChange={setItems} />

            <Button type="submit" disabled={createInvoice.isPending}>
              {createInvoice.isPending ? 'Generating…' : 'Generate Invoice'}
            </Button>
          </form>
        </Card>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} invoice{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteInvoices.isPending}>
              <Trash2 size={14} /> {bulkDeleteInvoices.isPending ? 'Deleting…' : 'Delete Selected'}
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
                  checked={!!data && data.invoices.length > 0 && selectedIds.size === data.invoices.length}
                  onChange={toggleSelectAll}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all invoices"
                />
              </th>
              <th className="px-4 py-3">Invoice #</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Due</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Files</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={7}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && data?.invoices.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={7}>
                  No invoices yet.
                </td>
              </tr>
            )}
            {data?.invoices.map((inv) => (
              <tr key={inv.id} className={`border-b border-surface-border last:border-0 ${selectedIds.has(inv.id) ? 'bg-accent/5' : ''}`}>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(inv.id)}
                    onChange={() => toggleSelected(inv.id)}
                    className="cursor-pointer accent-accent"
                    aria-label={`Select ${inv.invoice_number}`}
                  />
                </td>
                <td className="px-4 py-3 text-slate-200">{inv.invoice_number}</td>
                <td className="px-4 py-3 text-slate-400">{inv.client_name || '—'}</td>
                <td className="px-4 py-3 text-slate-300">{money(inv.total_amount)}</td>
                <td className="px-4 py-3 text-slate-400">
                  {inv.due_date ? new Date(inv.due_date).toLocaleDateString('en-IN') : '—'}
                </td>
                <td className="px-4 py-3">
                  <select
                    value={inv.status}
                    onChange={(e) => updateStatus.mutate({ id: inv.id, status: e.target.value as Invoice['status'] })}
                    className={`rounded-full border-0 px-2 py-1 text-xs ${INVOICE_STATUS_STYLES[inv.status]}`}
                  >
                    {(['unpaid', 'paid', 'overdue', 'cancelled'] as const).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {inv.pdf_path && (
                      <button
                        onClick={() => {
                          setDownloadError(null);
                          setPreviewTarget({
                            title: inv.invoice_number,
                            pdfUrl: `/invoices/${inv.id}/download`,
                            pdfFilename: `${inv.invoice_number}.pdf`,
                          });
                        }}
                        className="flex items-center gap-1 text-xs text-slate-200 hover:text-accent-hover hover:underline"
                      >
                        <Eye size={12} /> View
                      </button>
                    )}
                    {inv.pdf_path && (
                      <button
                        onClick={() => {
                          setDownloadError(null);
                          downloadFile(`/invoices/${inv.id}/download`, `${inv.invoice_number}.pdf`).catch(() =>
                            setDownloadError(`Failed to download "${inv.invoice_number}.pdf".`)
                          );
                        }}
                        className="flex items-center gap-1 text-xs text-accent-hover hover:underline"
                      >
                        <Download size={12} /> PDF
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteInvoice(inv)}
                      disabled={deleteInvoice.isPending && deleteInvoice.variables === inv.id}
                      className="flex items-center gap-1 text-xs text-red-400 hover:underline disabled:opacity-50"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {downloadError && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {downloadError}
        </div>
      )}

      <DocumentPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        onDownloadError={setDownloadError}
      />
    </div>
  );
}

export function DocumentsPage() {
  const [tab, setTab] = useUrlTab<'proposals' | 'invoices'>(['proposals', 'invoices'], 'proposals');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Documents</h1>
        <p className="text-sm text-slate-500">Proposals and invoices, generated as real DOCX/PDF files.</p>
      </div>

      <div className="flex gap-2 border-b border-surface-border">
        {(['proposals', 'invoices'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex items-center gap-2 border-b-2 px-4 py-2 text-sm capitalize ${
              tab === t ? 'border-accent text-slate-100' : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <FileText size={14} />
            {t}
          </button>
        ))}
      </div>

      {tab === 'proposals' ? <ProposalsTab /> : <InvoicesTab />}
    </div>
  );
}
