import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X, User, Briefcase, Landmark, Phone, History, Paperclip, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { confirmAction } from '@/store/confirm.store';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useDepartments, useBranches, useDesignations, useEmploymentTypes, useShifts, useSalaryComponents } from '@/hooks/useHrLookups';

interface EmployeeProfile {
  id: string;
  employee_code: string | null;
  name: string;
  email: string | null;
  status: string;
  joined_on: string;
  monthly_salary: string | null;
  department_id: string | null;
  branch_id: string | null;
  designation_id: string | null;
  employment_type_id: string | null;
  shift_id: string | null;
  reporting_manager_id: string | null;
  reporting_manager_name: string | null;
  direct_report_count: number;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relation: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  pan_number: string | null;
  aadhaar_number: string | null;
  probation_end_date: string | null;
  confirmation_date: string | null;
}

interface EmployeeDocument {
  id: string;
  doc_type: string;
  file_name: string;
  uploaded_at: string;
}

interface EmployeeEvent {
  id: string;
  event_type: string;
  description: string;
  event_date: string;
}

interface LeaveBalance {
  leaveTypeId: string;
  name: string;
  allocated: number | null;
  used: number;
  remaining: number | null;
}

interface SalaryStructureRow {
  id: string;
  salary_component_id: string;
  component_name: string;
  component_type: 'earning' | 'deduction';
  calculation: 'fixed' | 'percent_of_basic';
  amount: string;
}

interface OnboardingTask {
  id: string;
  task: string;
  is_done: boolean;
}

const STATUS_OPTIONS = ['active', 'probation', 'notice_period', 'on_leave', 'offboarded', 'terminated', 'retired'];

const TABS = [
  { key: 'overview' as const, label: 'Overview', icon: User },
  { key: 'employment' as const, label: 'Employment', icon: Briefcase },
  { key: 'bank' as const, label: 'Bank & Documents', icon: Landmark },
  { key: 'emergency' as const, label: 'Emergency Contact', icon: Phone },
  { key: 'timeline' as const, label: 'Timeline', icon: History },
];

function field(label: string, value: string | null | undefined) {
  return (
    <div>
      <p className="text-xs uppercase text-slate-500">{label}</p>
      <p className="text-sm text-slate-200">{value || '—'}</p>
    </div>
  );
}

export function EmployeeProfileDrawer({ employeeId, onClose }: { employeeId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('overview');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading } = useQuery<{ employee: EmployeeProfile }>({
    queryKey: ['hr-employee', employeeId],
    queryFn: async () => (await api.get(`/hr/employees/${employeeId}`)).data,
  });
  const employee = data?.employee;

  const { data: departments } = useDepartments();
  const { data: branches } = useBranches();
  const { data: designations } = useDesignations();
  const { data: employmentTypes } = useEmploymentTypes();
  const { data: shifts } = useShifts();

  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!employee) return;
    setForm({
      status: employee.status,
      departmentId: employee.department_id || '',
      branchId: employee.branch_id || '',
      designationId: employee.designation_id || '',
      employmentTypeId: employee.employment_type_id || '',
      shiftId: employee.shift_id || '',
      monthlySalary: employee.monthly_salary || '',
      dob: employee.dob?.slice(0, 10) || '',
      gender: employee.gender || '',
      phone: employee.phone || '',
      address: employee.address || '',
      probationEndDate: employee.probation_end_date?.slice(0, 10) || '',
      confirmationDate: employee.confirmation_date?.slice(0, 10) || '',
      emergencyContactName: employee.emergency_contact_name || '',
      emergencyContactPhone: employee.emergency_contact_phone || '',
      emergencyContactRelation: employee.emergency_contact_relation || '',
      bankName: employee.bank_name || '',
      bankAccountNumber: employee.bank_account_number || '',
      bankIfsc: employee.bank_ifsc || '',
      panNumber: employee.pan_number || '',
      aadhaarNumber: employee.aadhaar_number || '',
    });
  }, [employee]);

  const update = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => (await api.patch(`/hr/employees/${employeeId}`, patch)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-employee', employeeId] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['hr-employee-events', employeeId] });
    },
  });

  function saveSection(fields: string[]) {
    const patch: Record<string, unknown> = {};
    for (const f of fields) {
      const value = form[f];
      if (f === 'monthlySalary') {
        patch[f] = value ? Number(value) : null;
      } else {
        patch[f] = value || null;
      }
    }
    update.mutate(patch);
  }

  const { data: docsData } = useQuery<{ documents: EmployeeDocument[] }>({
    queryKey: ['hr-employee-documents', employeeId],
    queryFn: async () => (await api.get(`/hr/employees/${employeeId}/documents`)).data,
    enabled: tab === 'bank',
  });

  const uploadDoc = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return (
        await api.post(`/hr/employees/${employeeId}/documents`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      ).data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['hr-employee-documents', employeeId] }),
  });

  const deleteDoc = useMutation({
    mutationFn: async (docId: string) => api.delete(`/hr/employees/documents/${docId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['hr-employee-documents', employeeId] }),
  });

  const { data: eventsData } = useQuery<{ events: EmployeeEvent[] }>({
    queryKey: ['hr-employee-events', employeeId],
    queryFn: async () => (await api.get(`/hr/employees/${employeeId}/events`)).data,
    enabled: tab === 'timeline',
  });

  const { data: leaveBalanceData } = useQuery<{ balances: LeaveBalance[] }>({
    queryKey: ['hr-employee-leave-balance', employeeId],
    queryFn: async () => (await api.get(`/hr/employees/${employeeId}/leave-balance`)).data,
    enabled: tab === 'overview',
  });

  const { data: salaryStructureData } = useQuery<{ structure: SalaryStructureRow[] }>({
    queryKey: ['hr-employee-salary-structure', employeeId],
    queryFn: async () => (await api.get(`/hr/employees/${employeeId}/salary-structure`)).data,
    enabled: tab === 'overview',
  });
  const { data: salaryComponents } = useSalaryComponents();
  const [salaryRows, setSalaryRows] = useState<{ salaryComponentId: string; amount: string }[]>([]);

  useEffect(() => {
    if (!salaryStructureData) return;
    setSalaryRows(
      salaryStructureData.structure.map((r) => ({ salaryComponentId: r.salary_component_id, amount: r.amount }))
    );
  }, [salaryStructureData]);

  const saveSalaryStructure = useMutation({
    mutationFn: async () =>
      api.put(`/hr/employees/${employeeId}/salary-structure`, {
        components: salaryRows
          .filter((r) => r.salaryComponentId && r.amount)
          .map((r) => ({ salaryComponentId: r.salaryComponentId, amount: Number(r.amount) })),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['hr-employee-salary-structure', employeeId] }),
  });

  const { data: onboardingData } = useQuery<{ tasks: OnboardingTask[] }>({
    queryKey: ['hr-employee-onboarding-tasks', employeeId],
    queryFn: async () => (await api.get(`/hr/employees/${employeeId}/onboarding-tasks`)).data,
    enabled: tab === 'employment',
  });

  const toggleOnboardingTask = useMutation({
    mutationFn: async ({ taskId, isDone }: { taskId: string; isDone: boolean }) =>
      api.patch(`/hr/onboarding-tasks/${taskId}`, { isDone }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['hr-employee-onboarding-tasks', employeeId] }),
  });

  function addSalaryRow() {
    setSalaryRows((rows) => [...rows, { salaryComponentId: '', amount: '' }]);
  }
  function updateSalaryRow(index: number, patch: Partial<{ salaryComponentId: string; amount: string }>) {
    setSalaryRows((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  function removeSalaryRow(index: number) {
    setSalaryRows((rows) => rows.filter((_, i) => i !== index));
  }

  function handleOverviewSubmit(e: FormEvent) {
    e.preventDefault();
    saveSection(['status', 'departmentId', 'branchId', 'designationId', 'employmentTypeId', 'monthlySalary']);
  }

  function handleEmploymentSubmit(e: FormEvent) {
    e.preventDefault();
    saveSection(['dob', 'gender', 'phone', 'address', 'probationEndDate', 'confirmationDate', 'shiftId']);
  }

  function handleBankSubmit(e: FormEvent) {
    e.preventDefault();
    saveSection(['bankName', 'bankAccountNumber', 'bankIfsc', 'panNumber', 'aadhaarNumber']);
  }

  function handleEmergencySubmit(e: FormEvent) {
    e.preventDefault();
    saveSection(['emergencyContactName', 'emergencyContactPhone', 'emergencyContactRelation']);
  }

  async function handleDeleteDoc(doc: EmployeeDocument) {
    if (await confirmAction({ title: 'Delete document?', message: `"${doc.file_name}" will be permanently deleted.` })) {
      deleteDoc.mutate(doc.id);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col border-l border-surface-border bg-surface shadow-2xl">
        {isLoading || !employee ? (
          <div className="p-6 text-sm text-slate-500">Loading…</div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-surface-border p-4">
              <div>
                <p className="text-sm font-semibold text-slate-100">{employee.name}</p>
                <p className="text-xs text-slate-500">{employee.employee_code || 'No code'}</p>
              </div>
              <button onClick={onClose} className="rounded-md p-1.5 text-slate-500 hover:bg-surface-raised hover:text-slate-200">
                <X size={16} />
              </button>
            </div>

            <div className="flex flex-wrap gap-1 border-b border-surface-border px-3 py-2">
              {TABS.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs ${
                    tab === key ? 'bg-accent/15 text-accent-hover' : 'text-slate-400 hover:bg-surface-raised'
                  }`}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>

            <div className="scrollbar-thin flex-1 overflow-y-auto p-4">
              {tab === 'overview' && (
                <form onSubmit={handleOverviewSubmit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    {field('Email', employee.email)}
                    {field('Reporting Manager', employee.reporting_manager_name)}
                    {field('Joined On', new Date(employee.joined_on).toLocaleDateString('en-IN'))}
                    {field('Direct Reports', String(employee.direct_report_count))}
                  </div>

                  {leaveBalanceData && leaveBalanceData.balances.length > 0 && (
                    <div>
                      <p className="mb-1 text-xs uppercase text-slate-500">Leave Balance ({new Date().getFullYear()})</p>
                      <div className="space-y-1 rounded-lg border border-surface-border p-2">
                        {leaveBalanceData.balances.map((b) => (
                          <div key={b.leaveTypeId} className="flex items-center justify-between text-xs">
                            <span className="text-slate-300">{b.name}</span>
                            <span className="text-slate-500">
                              {b.allocated === null ? `${b.used} used` : `${b.remaining} of ${b.allocated} left`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="mb-1 text-xs uppercase text-slate-500">Salary Structure</p>
                    <div className="space-y-2 rounded-lg border border-surface-border p-2">
                      {salaryRows.length === 0 && (
                        <p className="text-xs text-slate-500">No structure configured — paid flat monthly salary.</p>
                      )}
                      {salaryRows.map((row, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <select
                            value={row.salaryComponentId}
                            onChange={(e) => updateSalaryRow(i, { salaryComponentId: e.target.value })}
                            className="flex-1 rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                          >
                            <option value="">Component</option>
                            {salaryComponents?.salaryComponents.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({c.component_type}, {c.calculation === 'percent_of_basic' ? '%' : 'fixed'})
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            value={row.amount}
                            onChange={(e) => updateSalaryRow(i, { amount: e.target.value })}
                            placeholder="Amount"
                            className="w-24 rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                          />
                          <button type="button" onClick={() => removeSalaryRow(i)} className="text-slate-500 hover:text-red-400">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                      <div className="flex gap-2">
                        <Button type="button" variant="outline" onClick={addSalaryRow}>
                          Add Component
                        </Button>
                        <Button
                          type="button"
                          onClick={() => saveSalaryStructure.mutate()}
                          disabled={saveSalaryStructure.isPending}
                        >
                          {saveSalaryStructure.isPending ? 'Saving…' : 'Save Structure'}
                        </Button>
                      </div>
                    </div>
                  </div>

                  <label className="block text-xs uppercase text-slate-500">Status</label>
                  <select
                    value={form.status || ''}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s.replace('_', ' ')}
                      </option>
                    ))}
                  </select>

                  <label className="block text-xs uppercase text-slate-500">Department</label>
                  <select
                    value={form.departmentId || ''}
                    onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}
                    className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="">—</option>
                    {departments?.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>

                  <label className="block text-xs uppercase text-slate-500">Branch</label>
                  <select
                    value={form.branchId || ''}
                    onChange={(e) => setForm((f) => ({ ...f, branchId: e.target.value }))}
                    className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="">—</option>
                    {branches?.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>

                  <label className="block text-xs uppercase text-slate-500">Designation</label>
                  <select
                    value={form.designationId || ''}
                    onChange={(e) => setForm((f) => ({ ...f, designationId: e.target.value }))}
                    className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="">—</option>
                    {designations?.designations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>

                  <label className="block text-xs uppercase text-slate-500">Employment Type</label>
                  <select
                    value={form.employmentTypeId || ''}
                    onChange={(e) => setForm((f) => ({ ...f, employmentTypeId: e.target.value }))}
                    className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="">—</option>
                    {employmentTypes?.employmentTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>

                  <label className="block text-xs uppercase text-slate-500">Monthly Salary</label>
                  <Input
                    type="number"
                    value={form.monthlySalary || ''}
                    onChange={(e) => setForm((f) => ({ ...f, monthlySalary: e.target.value }))}
                  />

                  <Button type="submit" disabled={update.isPending} className="w-full">
                    {update.isPending ? 'Saving…' : 'Save'}
                  </Button>
                </form>
              )}

              {tab === 'employment' && (
                <div className="space-y-5">
                <form onSubmit={handleEmploymentSubmit} className="space-y-3">
                  <label className="block text-xs uppercase text-slate-500">Date of Birth</label>
                  <Input type="date" value={form.dob || ''} onChange={(e) => setForm((f) => ({ ...f, dob: e.target.value }))} />

                  <label className="block text-xs uppercase text-slate-500">Gender</label>
                  <Input value={form.gender || ''} onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))} />

                  <label className="block text-xs uppercase text-slate-500">Phone</label>
                  <Input value={form.phone || ''} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />

                  <label className="block text-xs uppercase text-slate-500">Address</label>
                  <Input value={form.address || ''} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />

                  <label className="block text-xs uppercase text-slate-500">Shift</label>
                  <select
                    value={form.shiftId || ''}
                    onChange={(e) => setForm((f) => ({ ...f, shiftId: e.target.value }))}
                    className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <option value="">—</option>
                    {shifts?.shifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)})
                      </option>
                    ))}
                  </select>

                  <label className="block text-xs uppercase text-slate-500">Probation End Date</label>
                  <Input
                    type="date"
                    value={form.probationEndDate || ''}
                    onChange={(e) => setForm((f) => ({ ...f, probationEndDate: e.target.value }))}
                  />

                  <label className="block text-xs uppercase text-slate-500">Confirmation Date</label>
                  <Input
                    type="date"
                    value={form.confirmationDate || ''}
                    onChange={(e) => setForm((f) => ({ ...f, confirmationDate: e.target.value }))}
                  />

                  <Button type="submit" disabled={update.isPending} className="w-full">
                    {update.isPending ? 'Saving…' : 'Save'}
                  </Button>
                </form>

                {onboardingData && onboardingData.tasks.length > 0 && (
                  <div>
                    <p className="mb-1 text-xs uppercase text-slate-500">Onboarding Checklist</p>
                    <div className="space-y-1 rounded-lg border border-surface-border p-2">
                      {onboardingData.tasks.map((t) => (
                        <label key={t.id} className="flex items-center gap-2 text-xs text-slate-300">
                          <input
                            type="checkbox"
                            checked={t.is_done}
                            onChange={(e) => toggleOnboardingTask.mutate({ taskId: t.id, isDone: e.target.checked })}
                          />
                          <span className={t.is_done ? 'text-slate-500 line-through' : ''}>{t.task}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                </div>
              )}

              {tab === 'bank' && (
                <div className="space-y-5">
                  <form onSubmit={handleBankSubmit} className="space-y-3">
                    <label className="block text-xs uppercase text-slate-500">Bank Name</label>
                    <Input value={form.bankName || ''} onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value }))} />

                    <label className="block text-xs uppercase text-slate-500">Account Number</label>
                    <Input
                      value={form.bankAccountNumber || ''}
                      onChange={(e) => setForm((f) => ({ ...f, bankAccountNumber: e.target.value }))}
                    />

                    <label className="block text-xs uppercase text-slate-500">IFSC</label>
                    <Input value={form.bankIfsc || ''} onChange={(e) => setForm((f) => ({ ...f, bankIfsc: e.target.value }))} />

                    <label className="block text-xs uppercase text-slate-500">PAN Number</label>
                    <Input value={form.panNumber || ''} onChange={(e) => setForm((f) => ({ ...f, panNumber: e.target.value }))} />

                    <label className="block text-xs uppercase text-slate-500">Aadhaar Number</label>
                    <Input
                      value={form.aadhaarNumber || ''}
                      onChange={(e) => setForm((f) => ({ ...f, aadhaarNumber: e.target.value }))}
                    />

                    <Button type="submit" disabled={update.isPending} className="w-full">
                      {update.isPending ? 'Saving…' : 'Save'}
                    </Button>
                  </form>

                  <div>
                    <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
                      <Paperclip size={12} /> Documents
                    </p>
                    <div className="space-y-1">
                      {docsData?.documents.length === 0 && <p className="text-xs text-slate-500">No documents uploaded.</p>}
                      {docsData?.documents.map((d) => (
                        <div key={d.id} className="flex items-center justify-between gap-2">
                          <button
                            onClick={() => downloadFile(`/hr/employees/documents/${d.id}/download`, d.file_name)}
                            className="flex items-center gap-2 text-xs text-accent-hover hover:underline"
                          >
                            <Paperclip size={12} /> {d.file_name}
                          </button>
                          <button onClick={() => handleDeleteDoc(d)} className="text-slate-500 hover:text-red-400">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadDoc.mutate(file);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-2"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadDoc.isPending}
                    >
                      <Paperclip size={14} /> {uploadDoc.isPending ? 'Uploading…' : 'Upload Document'}
                    </Button>
                  </div>
                </div>
              )}

              {tab === 'emergency' && (
                <form onSubmit={handleEmergencySubmit} className="space-y-3">
                  <label className="block text-xs uppercase text-slate-500">Contact Name</label>
                  <Input
                    value={form.emergencyContactName || ''}
                    onChange={(e) => setForm((f) => ({ ...f, emergencyContactName: e.target.value }))}
                  />

                  <label className="block text-xs uppercase text-slate-500">Contact Phone</label>
                  <Input
                    value={form.emergencyContactPhone || ''}
                    onChange={(e) => setForm((f) => ({ ...f, emergencyContactPhone: e.target.value }))}
                  />

                  <label className="block text-xs uppercase text-slate-500">Relation</label>
                  <Input
                    value={form.emergencyContactRelation || ''}
                    onChange={(e) => setForm((f) => ({ ...f, emergencyContactRelation: e.target.value }))}
                  />

                  <Button type="submit" disabled={update.isPending} className="w-full">
                    {update.isPending ? 'Saving…' : 'Save'}
                  </Button>
                </form>
              )}

              {tab === 'timeline' && (
                <div className="space-y-3">
                  {eventsData?.events.length === 0 && <p className="text-xs text-slate-500">No timeline events yet.</p>}
                  {eventsData?.events.map((ev) => (
                    <div key={ev.id} className="border-l-2 border-surface-border pl-3">
                      <p className="text-xs text-slate-500">{new Date(ev.event_date).toLocaleDateString('en-IN')}</p>
                      <p className="text-sm text-slate-200">{ev.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
