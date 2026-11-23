import { Fragment, type FormEvent, type MouseEvent, useRef, useState } from 'react';
import { useUrlTab } from '@/lib/useUrlTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, FileText, LogIn, LogOut, Users, Calendar, CalendarDays, Wallet, Download, Trash2, Network, UserPlus, Package, LifeBuoy, LayoutDashboard } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useDepartments, useDesignations, useLeaveTypes, useSalaryComponents } from '@/hooks/useHrLookups';
import { LeaveCalendarTab } from '@/components/hr/LeaveCalendarTab';
import { RecruitmentTab } from '@/components/hr/RecruitmentTab';
import { AssetsTab } from '@/components/hr/AssetsTab';
import { HelpDeskTab } from '@/components/hr/HelpDeskTab';
import { DashboardTab } from '@/components/hr/DashboardTab';
import { EmployeeProfileDrawer } from '@/components/hr/EmployeeProfileDrawer';
import { OrgChartTab } from '@/components/hr/OrgChartTab';

interface Employee {
  id: string;
  employee_code: string | null;
  name: string;
  email: string | null;
  designation_title: string | null;
  department_name: string | null;
  monthly_salary: string | null;
  status: string;
}

interface AttendanceRow {
  id: string;
  employee_id: string;
  employee_name: string;
  check_in: string | null;
  check_out: string | null;
  auto_checked_out: boolean;
}

interface LeaveRow {
  id: string;
  employee_name: string;
  leave_type_name: string | null;
  start_date: string;
  end_date: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
  is_half_day: boolean;
}

interface PayrollRun {
  id: string;
  period_month: number;
  period_year: number;
  run_date: string;
  employee_count: number;
  total_net_pay: string;
}

interface Payslip {
  id: string;
  employee_name: string;
  gross_pay: string;
  deductions: string;
  net_pay: string;
  pdf_path: string | null;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function money(value: string | number) {
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

function useEmployees() {
  return useQuery<{ employees: Employee[] }>({
    queryKey: ['employees'],
    queryFn: async () => (await api.get('/hr/employees')).data,
  });
}

function EmployeesTab() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useEmployees();
  const { data: departments } = useDepartments();
  const { data: designations } = useDesignations();
  const [showForm, setShowForm] = useState(false);
  const [openEmployeeId, setOpenEmployeeId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [designationId, setDesignationId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [salary, setSalary] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const createEmployee = useMutation({
    mutationFn: async () =>
      (
        await api.post('/hr/employees', {
          name,
          designationId: designationId || undefined,
          departmentId: departmentId || undefined,
          monthlySalary: salary ? Number(salary) : undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setName('');
      setDesignationId('');
      setDepartmentId('');
      setSalary('');
      setShowForm(false);
    },
  });

  const generateOffer = useMutation({
    mutationFn: async (id: string) => (await api.post(`/hr/employees/${id}/offer-letter`)).data,
    onSuccess: (_data, id) => {
      const employee = data?.employees.find((e) => e.id === id);
      downloadFile(`/hr/employees/${id}/offer-letter`, `offer-letter-${employee?.name || id}.pdf`);
    },
  });

  const deleteEmployee = useMutation({
    mutationFn: async (id: string) => api.delete(`/hr/employees/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['employees'] }),
  });

  const bulkDeleteEmployees = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/hr/employees/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteEmployee(e: MouseEvent, employee: Employee) {
    e.stopPropagation();
    if (
      await confirmAction({
        title: 'Delete employee?',
        message: `"${employee.name}" will move to Trash and can be restored within 30 days, after which it's permanently deleted, along with their attendance, leave, and payslip history.`,
      })
    ) {
      deleteEmployee.mutate(employee.id);
    }
  }

  function toggleSelected(e: MouseEvent, id: string) {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} employee${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteEmployees.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    createEmployee.mutate();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Team roster, roles, and offer letter generation. Click a row to open the full profile.</p>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New Employee
        </Button>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <select
              value={designationId}
              onChange={(e) => setDesignationId(e.target.value)}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">Designation</option>
              {designations?.designations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">Department</option>
              {departments?.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <Input
              type="number"
              placeholder="Monthly salary"
              value={salary}
              onChange={(e) => setSalary(e.target.value)}
            />
            <Button type="submit" className="sm:col-span-4" disabled={createEmployee.isPending}>
              {createEmployee.isPending ? 'Saving…' : 'Save Employee'}
            </Button>
          </form>
        </Card>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} employee{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteEmployees.isPending}>
              <Trash2 size={14} /> {bulkDeleteEmployees.isPending ? 'Deleting…' : 'Delete Selected'}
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
                  checked={!!data && data.employees.length > 0 && selectedIds.size === data.employees.length}
                  onChange={() => setSelectedIds((prev) => (data && prev.size === data.employees.length ? new Set() : new Set(data?.employees.map((e) => e.id))))}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all employees"
                />
              </th>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Designation</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Offer Letter</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={8}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && data?.employees.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={8}>
                  No employees yet.
                </td>
              </tr>
            )}
            {data?.employees.map((emp) => (
              <tr
                key={emp.id}
                onClick={() => setOpenEmployeeId(emp.id)}
                className={`cursor-pointer border-b border-surface-border last:border-0 hover:bg-surface ${selectedIds.has(emp.id) ? 'bg-accent/5' : ''}`}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(emp.id)}
                    onClick={(e) => toggleSelected(e, emp.id)}
                    onChange={() => {}}
                    className="cursor-pointer accent-accent"
                    aria-label={`Select ${emp.name}`}
                  />
                </td>
                <td className="px-4 py-3 text-slate-500">{emp.employee_code || '—'}</td>
                <td className="px-4 py-3 text-slate-200">{emp.name}</td>
                <td className="px-4 py-3 text-slate-400">{emp.designation_title || '—'}</td>
                <td className="px-4 py-3 text-slate-400">{emp.department_name || '—'}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-emerald-500/15 px-2 py-1 text-xs text-emerald-400">
                    {emp.status}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      generateOffer.mutate(emp.id);
                    }}
                    className="flex items-center gap-1 text-xs text-accent-hover hover:underline"
                  >
                    <FileText size={12} /> Generate
                  </button>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={(e) => handleDeleteEmployee(e, emp)}
                    disabled={deleteEmployee.isPending && deleteEmployee.variables === emp.id}
                    className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {openEmployeeId && <EmployeeProfileDrawer employeeId={openEmployeeId} onClose={() => setOpenEmployeeId(null)} />}
    </div>
  );
}

// Best-effort location capture — resolves to null (never rejects) on
// missing permission, unsupported API, or timeout, so a punch never blocks
// on geolocation.
function getGeolocation(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 3000 }
    );
  });
}

function AttendanceTab() {
  const queryClient = useQueryClient();
  const { data: employees } = useEmployees();
  const { data, isLoading } = useQuery<{ attendance: AttendanceRow[] }>({
    queryKey: ['attendance'],
    queryFn: async () => (await api.get('/hr/attendance')).data,
  });

  function invalidateAttendance() {
    queryClient.invalidateQueries({ queryKey: ['attendance'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-report'] });
  }

  const checkIn = useMutation({
    mutationFn: async (id: string) => {
      const geo = await getGeolocation();
      return api.post(`/hr/employees/${id}/check-in`, geo || {});
    },
    onSuccess: invalidateAttendance,
  });
  const checkOut = useMutation({
    mutationFn: async (id: string) => {
      const geo = await getGeolocation();
      return api.post(`/hr/employees/${id}/check-out`, geo || {});
    },
    onSuccess: invalidateAttendance,
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Today's attendance. Pick an employee to check in or out.</p>

      <Card>
        <div className="flex flex-wrap gap-2">
          {employees?.employees.map((emp) => {
            const record = data?.attendance.find((a) => a.employee_id === emp.id);
            return (
              <div key={emp.id} className="flex items-center gap-2 rounded-lg border border-surface-border px-3 py-2">
                <span className="text-sm text-slate-200">{emp.name}</span>
                {!record?.check_in && (
                  <button
                    onClick={() => checkIn.mutate(emp.id)}
                    className="flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                  >
                    <LogIn size={12} /> Check in
                  </button>
                )}
                {record?.check_in && !record?.check_out && (
                  <button
                    onClick={() => checkOut.mutate(emp.id)}
                    className="flex items-center gap-1 text-xs text-amber-400 hover:underline"
                  >
                    <LogOut size={12} /> Check out
                  </button>
                )}
                {record?.check_out && <span className="text-xs text-slate-500">Done for today</span>}
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Check In</th>
              <th className="px-4 py-3">Check Out</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={3}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && data?.attendance.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={3}>
                  No check-ins today.
                </td>
              </tr>
            )}
            {data?.attendance.map((a) => (
              <tr key={a.id} className="border-b border-surface-border last:border-0">
                <td className="px-4 py-3 text-slate-200">{a.employee_name}</td>
                <td className="px-4 py-3 text-slate-400">
                  {a.check_in ? new Date(a.check_in).toLocaleTimeString('en-IN') : '—'}
                </td>
                <td className="px-4 py-3 text-slate-400">
                  {a.check_out ? new Date(a.check_out).toLocaleTimeString('en-IN') : '—'}
                  {a.auto_checked_out && (
                    <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300" title="Automatically checked out at shift end — the employee didn't check out manually">
                      Auto
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <AttendanceCorrectionsCard />
      <AttendanceReportCard />
    </div>
  );
}

interface CorrectionRow {
  id: string;
  employee_name: string;
  work_date: string;
  requested_check_in: string | null;
  requested_check_out: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

function AttendanceCorrectionsCard() {
  const queryClient = useQueryClient();
  const { data: employees } = useEmployees();
  const { data, isLoading } = useQuery<{ corrections: CorrectionRow[] }>({
    queryKey: ['attendance-corrections'],
    queryFn: async () => (await api.get('/hr/attendance/corrections')).data,
  });

  const [employeeId, setEmployeeId] = useState('');
  const [workDate, setWorkDate] = useState('');
  const [requestedCheckIn, setRequestedCheckIn] = useState('');
  const [requestedCheckOut, setRequestedCheckOut] = useState('');
  const [reason, setReason] = useState('');

  const requestCorrection = useMutation({
    mutationFn: async () =>
      (
        await api.post('/hr/attendance/corrections', {
          employeeId,
          workDate,
          requestedCheckIn: requestedCheckIn || undefined,
          requestedCheckOut: requestedCheckOut || undefined,
          reason,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendance-corrections'] });
      setEmployeeId('');
      setWorkDate('');
      setRequestedCheckIn('');
      setRequestedCheckOut('');
      setReason('');
    },
  });

  const resolveCorrection = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'approved' | 'rejected' }) =>
      api.patch(`/hr/attendance/corrections/${id}/status`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendance-corrections'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-report'] });
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!employeeId || !workDate || !reason.trim()) return;
    requestCorrection.mutate();
  }

  const pending = data?.corrections.filter((c) => c.status === 'pending') || [];

  return (
    <Card>
      <p className="mb-3 text-sm font-medium text-slate-200">Correction Requests</p>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
          required
        >
          <option value="">Employee</option>
          {employees?.employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name}
            </option>
          ))}
        </select>
        <Input type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} required />
        <Input type="time" placeholder="Check in" value={requestedCheckIn} onChange={(e) => setRequestedCheckIn(e.target.value)} />
        <Input type="time" placeholder="Check out" value={requestedCheckOut} onChange={(e) => setRequestedCheckOut(e.target.value)} />
        <Input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required />
        <Button type="submit" disabled={requestCorrection.isPending}>
          Submit
        </Button>
      </form>

      <div className="mt-4 space-y-2">
        {isLoading && <p className="text-xs text-slate-500">Loading…</p>}
        {!isLoading && pending.length === 0 && <p className="text-xs text-slate-500">No pending correction requests.</p>}
        {pending.map((c) => (
          <div key={c.id} className="flex items-center justify-between rounded-lg border border-surface-border px-3 py-2 text-sm">
            <div>
              <span className="text-slate-200">{c.employee_name}</span>
              <span className="text-slate-500">
                {' '}
                — {new Date(c.work_date).toLocaleDateString('en-IN')}: {c.requested_check_in || '—'} to{' '}
                {c.requested_check_out || '—'} ({c.reason})
              </span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => resolveCorrection.mutate({ id: c.id, status: 'approved' })}
                className="text-xs text-emerald-400 hover:underline"
              >
                Approve
              </button>
              <button
                onClick={() => resolveCorrection.mutate({ id: c.id, status: 'rejected' })}
                className="text-xs text-red-400 hover:underline"
              >
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

interface AttendanceSummaryRow {
  employeeId: string;
  employeeName: string;
  present: number;
  late: number;
  early: number;
}

function AttendanceReportCard() {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(monthAgo);
  const [endDate, setEndDate] = useState(today);

  const { data, isLoading } = useQuery<{ summary: AttendanceSummaryRow[] }>({
    queryKey: ['attendance-report', startDate, endDate],
    queryFn: async () => (await api.get('/hr/attendance/report', { params: { startDate, endDate } })).data,
  });

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-200">Report</p>
        <div className="flex items-center gap-2">
          <div className="w-36">
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <span className="text-xs text-slate-500">to</span>
          <div className="w-36">
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>
      </div>

      <table className="w-full text-left text-sm">
        <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
          <tr>
            <th className="px-2 py-2">Employee</th>
            <th className="px-2 py-2">Present</th>
            <th className="px-2 py-2">Late</th>
            <th className="px-2 py-2">Early</th>
          </tr>
        </thead>
        <tbody>
          {isLoading && (
            <tr>
              <td className="px-2 py-3 text-slate-500" colSpan={4}>
                Loading…
              </td>
            </tr>
          )}
          {!isLoading && data?.summary.length === 0 && (
            <tr>
              <td className="px-2 py-3 text-slate-500" colSpan={4}>
                No attendance records in this range.
              </td>
            </tr>
          )}
          {data?.summary.map((s) => (
            <tr key={s.employeeId} className="border-b border-surface-border last:border-0">
              <td className="px-2 py-2 text-slate-200">{s.employeeName}</td>
              <td className="px-2 py-2 text-slate-400">{s.present}</td>
              <td className="px-2 py-2 text-amber-400">{s.late}</td>
              <td className="px-2 py-2 text-amber-400">{s.early}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function LeavesTab() {
  const queryClient = useQueryClient();
  const { data: employees } = useEmployees();
  const { data: leaveTypes } = useLeaveTypes();
  const { data, isLoading } = useQuery<{ leaves: LeaveRow[] }>({
    queryKey: ['leaves'],
    queryFn: async () => (await api.get('/hr/leaves')).data,
  });

  const [employeeId, setEmployeeId] = useState('');
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const requestLeave = useMutation({
    mutationFn: async () =>
      (await api.post('/hr/leaves', { employeeId, leaveTypeId, startDate, endDate, reason, isHalfDay })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
      setEmployeeId('');
      setLeaveTypeId('');
      setStartDate('');
      setEndDate('');
      setReason('');
      setIsHalfDay(false);
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: LeaveRow['status'] }) =>
      api.patch(`/hr/leaves/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['leaves'] }),
  });

  const deleteLeave = useMutation({
    mutationFn: async (id: string) => api.delete(`/hr/leaves/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['leaves'] }),
  });

  const bulkDeleteLeaves = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/hr/leaves/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteLeave(leave: LeaveRow) {
    if (
      await confirmAction({
        title: 'Delete leave request?',
        message: `${leave.employee_name}'s leave request will move to Trash and can be restored within 30 days, after which it's permanently deleted.`,
      })
    ) {
      deleteLeave.mutate(leave.id);
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} leave request${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteLeaves.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!employeeId || !leaveTypeId || !startDate || !endDate) return;
    requestLeave.mutate();
  }

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            required
          >
            <option value="">Employee</option>
            {employees?.employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>
          <select
            value={leaveTypeId}
            onChange={(e) => setLeaveTypeId(e.target.value)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            required
          >
            <option value="">Leave Type</option>
            {leaveTypes?.leaveTypes.map((lt) => (
              <option key={lt.id} value={lt.id}>
                {lt.name}
              </option>
            ))}
          </select>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
          <Input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button type="submit" disabled={requestLeave.isPending}>
            Request
          </Button>
          <label className="flex items-center gap-2 text-xs text-slate-400 sm:col-span-6">
            <input type="checkbox" checked={isHalfDay} onChange={(e) => setIsHalfDay(e.target.checked)} />
            Half day
          </label>
        </form>
      </Card>

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} leave request{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteLeaves.isPending}>
              <Trash2 size={14} /> {bulkDeleteLeaves.isPending ? 'Deleting…' : 'Delete Selected'}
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
                  checked={!!data && data.leaves.length > 0 && selectedIds.size === data.leaves.length}
                  onChange={() => setSelectedIds((prev) => (data && prev.size === data.leaves.length ? new Set() : new Set(data?.leaves.map((l) => l.id))))}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all leave requests"
                />
              </th>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Dates</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"></th>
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
            {!isLoading && data?.leaves.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={7}>
                  No leave requests yet.
                </td>
              </tr>
            )}
            {data?.leaves.map((l) => (
              <tr key={l.id} className={`border-b border-surface-border last:border-0 ${selectedIds.has(l.id) ? 'bg-accent/5' : ''}`}>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(l.id)}
                    onChange={() => toggleSelected(l.id)}
                    className="cursor-pointer accent-accent"
                    aria-label={`Select ${l.employee_name}'s leave request`}
                  />
                </td>
                <td className="px-4 py-3 text-slate-200">{l.employee_name}</td>
                <td className="px-4 py-3 text-slate-400">{l.leave_type_name || '—'}</td>
                <td className="px-4 py-3 text-slate-400">
                  {new Date(l.start_date).toLocaleDateString('en-IN')} –{' '}
                  {new Date(l.end_date).toLocaleDateString('en-IN')}
                  {l.is_half_day && <span className="ml-1 text-slate-500">(half day)</span>}
                </td>
                <td className="px-4 py-3 text-slate-400">{l.reason || '—'}</td>
                <td className="px-4 py-3">
                  <select
                    value={l.status}
                    onChange={(e) => updateStatus.mutate({ id: l.id, status: e.target.value as LeaveRow['status'] })}
                    className="rounded-full border-0 bg-surface-border px-2 py-1 text-xs text-slate-200"
                  >
                    {(['pending', 'approved', 'rejected'] as const).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => handleDeleteLeave(l)}
                    disabled={deleteLeave.isPending && deleteLeave.variables === l.id}
                    className="text-slate-500 hover:text-red-400 disabled:opacity-50"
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

function PayrollTab() {
  const queryClient = useQueryClient();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data, isLoading } = useQuery<{ runs: PayrollRun[] }>({
    queryKey: ['payroll-runs'],
    queryFn: async () => (await api.get('/hr/payroll/runs')).data,
  });

  const { data: runDetail } = useQuery<{ payslips: Payslip[] }>({
    queryKey: ['payroll-run', expandedRunId],
    queryFn: async () => (await api.get(`/hr/payroll/runs/${expandedRunId}`)).data,
    enabled: !!expandedRunId,
  });

  const runPayroll = useMutation({
    mutationFn: async () => (await api.post('/hr/payroll/runs', { month, year })).data,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
      setExpandedRunId(result.run.id);
    },
  });

  const deleteRun = useMutation({
    mutationFn: async (id: string) => api.delete(`/hr/payroll/runs/${id}`),
    onSuccess: () => {
      setExpandedRunId(null);
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
    },
  });

  const bulkDeleteRuns = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/hr/payroll/runs/${id}`))),
    onSuccess: () => {
      setExpandedRunId(null);
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteRun(e: MouseEvent, run: PayrollRun) {
    e.stopPropagation();
    if (
      await confirmAction({
        title: 'Delete payroll run?',
        message: `${MONTH_NAMES[run.period_month - 1]} ${run.period_year}'s payroll run and its ${run.employee_count} payslip${run.employee_count === 1 ? '' : 's'} will move to Trash and can be restored within 30 days, after which it's permanently deleted. The salary expense already logged in Finance stays linked.`,
      })
    ) {
      deleteRun.mutate(run.id);
    }
  }

  function toggleSelected(e: MouseEvent, id: string) {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} payroll run${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteRuns.mutate(ids);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Pays each active employee's full monthly salary and logs it to Finance as an expense. No tax/PF
          deductions are computed — this isn't a compliance engine.
        </p>
        <div className="flex items-center gap-2">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
          >
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <Input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-24"
          />
          <Button onClick={() => runPayroll.mutate()} disabled={runPayroll.isPending}>
            <Wallet size={16} /> {runPayroll.isPending ? 'Running…' : 'Run Payroll'}
          </Button>
        </div>
      </div>

      {runPayroll.isError && (
        <p className="text-sm text-red-400">
          {(runPayroll.error as any)?.response?.data?.error || 'Failed to run payroll.'}
        </p>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} run{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteRuns.isPending}>
              <Trash2 size={14} /> {bulkDeleteRuns.isPending ? 'Deleting…' : 'Delete Selected'}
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
                  checked={!!data && data.runs.length > 0 && selectedIds.size === data.runs.length}
                  onChange={() => setSelectedIds((prev) => (data && prev.size === data.runs.length ? new Set() : new Set(data?.runs.map((r) => r.id))))}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all payroll runs"
                />
              </th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3">Employees</th>
              <th className="px-4 py-3">Total Net Pay</th>
              <th className="px-4 py-3">Run Date</th>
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
            {!isLoading && data?.runs.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={6}>
                  No payroll runs yet.
                </td>
              </tr>
            )}
            {data?.runs.map((run) => (
              <Fragment key={run.id}>
                <tr className={`border-b border-surface-border last:border-0 ${selectedIds.has(run.id) ? 'bg-accent/5' : ''}`}>
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(run.id)}
                      onClick={(e) => toggleSelected(e, run.id)}
                      onChange={() => {}}
                      className="cursor-pointer accent-accent"
                      aria-label={`Select ${MONTH_NAMES[run.period_month - 1]} ${run.period_year} payroll run`}
                    />
                  </td>
                  <td className="px-4 py-3 text-slate-200">
                    {MONTH_NAMES[run.period_month - 1]} {run.period_year}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{run.employee_count}</td>
                  <td className="px-4 py-3 text-slate-300">{money(run.total_net_pay)}</td>
                  <td className="px-4 py-3 text-slate-400">{new Date(run.run_date).toLocaleDateString('en-IN')}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setExpandedRunId(expandedRunId === run.id ? null : run.id)}
                        className="text-xs text-accent-hover hover:underline"
                      >
                        {expandedRunId === run.id ? 'Hide payslips' : 'View payslips'}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          downloadFile(
                            `/hr/payroll/runs/${run.id}/bank-transfer`,
                            `bank-transfer-${MONTH_NAMES[run.period_month - 1]}-${run.period_year}.csv`
                          );
                        }}
                        className="text-xs text-accent-hover hover:underline"
                      >
                        Bank Transfer CSV
                      </button>
                      <button
                        onClick={(e) => handleDeleteRun(e, run)}
                        disabled={deleteRun.isPending && deleteRun.variables === run.id}
                        className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
                {expandedRunId === run.id && (
                  <tr className="border-b border-surface-border last:border-0">
                    <td colSpan={6} className="bg-surface px-4 py-3">
                      <div className="space-y-2">
                        {runDetail?.payslips.map((p) => (
                          <div key={p.id} className="flex items-center justify-between text-xs">
                            <span className="text-slate-300">{p.employee_name}</span>
                            <span className="text-slate-500">
                              Gross {money(p.gross_pay)} — Net {money(p.net_pay)}
                            </span>
                            {p.pdf_path && (
                              <button
                                onClick={() =>
                                  downloadFile(
                                    `/hr/payroll/payslips/${p.id}/download`,
                                    `payslip-${p.employee_name}.pdf`
                                  )
                                }
                                className="flex items-center gap-1 text-accent-hover hover:underline"
                              >
                                <Download size={12} /> Payslip
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>

      <SalaryComponentsCard />
      <ReimbursementsCard />
    </div>
  );
}

function SalaryComponentsCard() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useSalaryComponents();
  const [name, setName] = useState('');
  const [componentType, setComponentType] = useState<'earning' | 'deduction'>('earning');
  const [calculation, setCalculation] = useState<'fixed' | 'percent_of_basic'>('fixed');

  const createComponent = useMutation({
    mutationFn: async () =>
      (await api.post('/hr/salary-components', { name, componentType, calculation })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-salary-components'] });
      setName('');
      setComponentType('earning');
      setCalculation('fixed');
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    createComponent.mutate();
  }

  return (
    <Card>
      <p className="mb-3 text-sm font-medium text-slate-200">Salary Components</p>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Input placeholder="Component name" value={name} onChange={(e) => setName(e.target.value)} required />
        <select
          value={componentType}
          onChange={(e) => setComponentType(e.target.value as 'earning' | 'deduction')}
          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="earning">Earning</option>
          <option value="deduction">Deduction</option>
        </select>
        <select
          value={calculation}
          onChange={(e) => setCalculation(e.target.value as 'fixed' | 'percent_of_basic')}
          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="fixed">Fixed amount</option>
          <option value="percent_of_basic">% of Basic</option>
        </select>
        <Button type="submit" disabled={createComponent.isPending}>
          Add
        </Button>
      </form>

      <div className="mt-4 space-y-1">
        {isLoading && <p className="text-xs text-slate-500">Loading…</p>}
        {data?.salaryComponents.map((c) => (
          <div key={c.id} className="flex items-center justify-between text-xs">
            <span className="text-slate-300">{c.name}</span>
            <span className="text-slate-500">
              {c.component_type} — {c.calculation === 'percent_of_basic' ? '% of Basic' : 'fixed'}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

interface ReimbursementRow {
  id: string;
  employee_name: string;
  category: string;
  description: string;
  amount: string;
  spent_on: string;
  status: 'pending' | 'approved' | 'rejected';
  receipt_object_key: string | null;
}

const REIMBURSEMENT_CATEGORIES = ['travel', 'food', 'fuel', 'medical', 'internet', 'other'] as const;

function ReimbursementsCard() {
  const queryClient = useQueryClient();
  const { data: employees } = useEmployees();
  const { data, isLoading } = useQuery<{ reimbursements: ReimbursementRow[] }>({
    queryKey: ['reimbursements'],
    queryFn: async () => (await api.get('/hr/reimbursements')).data,
  });

  const [employeeId, setEmployeeId] = useState('');
  const [category, setCategory] = useState<(typeof REIMBURSEMENT_CATEGORIES)[number]>('travel');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const requestReimbursement = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append('employeeId', employeeId);
      formData.append('category', category);
      formData.append('description', description);
      formData.append('amount', amount);
      if (receipt) formData.append('receipt', receipt);
      return (await api.post('/hr/reimbursements', formData, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reimbursements'] });
      setEmployeeId('');
      setDescription('');
      setAmount('');
      setReceipt(null);
    },
  });

  const resolveReimbursement = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'approved' | 'rejected' }) =>
      api.patch(`/hr/reimbursements/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reimbursements'] }),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!employeeId || !description.trim() || !amount) return;
    requestReimbursement.mutate();
  }

  const pending = data?.reimbursements.filter((r) => r.status === 'pending') || [];

  return (
    <Card>
      <p className="mb-3 text-sm font-medium text-slate-200">Reimbursements</p>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
          required
        >
          <option value="">Employee</option>
          {employees?.employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as (typeof REIMBURSEMENT_CATEGORIES)[number])}
          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
        >
          {REIMBURSEMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <Input placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} required />
        <Input type="number" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => setReceipt(e.target.files?.[0] || null)}
        />
        <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
          {receipt ? receipt.name.slice(0, 12) : 'Receipt'}
        </Button>
        <Button type="submit" disabled={requestReimbursement.isPending}>
          Submit
        </Button>
      </form>

      <div className="mt-4 space-y-2">
        {isLoading && <p className="text-xs text-slate-500">Loading…</p>}
        {!isLoading && pending.length === 0 && <p className="text-xs text-slate-500">No pending reimbursement claims.</p>}
        {pending.map((r) => (
          <div key={r.id} className="flex items-center justify-between rounded-lg border border-surface-border px-3 py-2 text-sm">
            <div>
              <span className="text-slate-200">{r.employee_name}</span>
              <span className="text-slate-500">
                {' '}
                — {r.category}: {r.description} ({money(r.amount)})
              </span>
              {r.receipt_object_key && (
                <button
                  onClick={() => downloadFile(`/hr/reimbursements/${r.id}/receipt`, `receipt-${r.id.slice(0, 8)}`)}
                  className="ml-2 text-accent-hover hover:underline"
                >
                  Receipt
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => resolveReimbursement.mutate({ id: r.id, status: 'approved' })}
                className="text-xs text-emerald-400 hover:underline"
              >
                Approve
              </button>
              <button
                onClick={() => resolveReimbursement.mutate({ id: r.id, status: 'rejected' })}
                className="text-xs text-red-400 hover:underline"
              >
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

type HrTab = 'dashboard' | 'employees' | 'orgchart' | 'attendance' | 'leaves' | 'leavecalendar' | 'payroll' | 'recruitment' | 'assets' | 'helpdesk';
const HR_TAB_KEYS: HrTab[] = [
  'dashboard', 'employees', 'orgchart', 'attendance', 'leaves', 'leavecalendar', 'payroll', 'recruitment', 'assets', 'helpdesk',
];

export function HrPage() {
  const [tab, setTab] = useUrlTab<HrTab>(HR_TAB_KEYS as HrTab[], 'dashboard');

  const TABS = [
    { key: 'dashboard' as const, label: 'Dashboard', icon: LayoutDashboard },
    { key: 'employees' as const, label: 'Employees', icon: Users },
    { key: 'orgchart' as const, label: 'Org Chart', icon: Network },
    { key: 'attendance' as const, label: 'Attendance', icon: LogIn },
    { key: 'leaves' as const, label: 'Leaves', icon: Calendar },
    { key: 'leavecalendar' as const, label: 'Leave Calendar', icon: CalendarDays },
    { key: 'payroll' as const, label: 'Payroll', icon: Wallet },
    { key: 'recruitment' as const, label: 'Recruitment', icon: UserPlus },
    { key: 'assets' as const, label: 'Assets', icon: Package },
    { key: 'helpdesk' as const, label: 'Help Desk', icon: LifeBuoy },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">HR</h1>
        <p className="text-sm text-slate-500">Team roster, attendance, and leave management.</p>
      </div>

      <div className="flex gap-2 border-b border-surface-border">
        {TABS.map(({ key, label, icon: Icon }) => (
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

      {tab === 'dashboard' && <DashboardTab />}
      {tab === 'employees' && <EmployeesTab />}
      {tab === 'orgchart' && <OrgChartTab />}
      {tab === 'attendance' && <AttendanceTab />}
      {tab === 'leaves' && <LeavesTab />}
      {tab === 'leavecalendar' && <LeaveCalendarTab />}
      {tab === 'payroll' && <PayrollTab />}
      {tab === 'recruitment' && <RecruitmentTab />}
      {tab === 'assets' && <AssetsTab />}
      {tab === 'helpdesk' && <HelpDeskTab />}
    </div>
  );
}
