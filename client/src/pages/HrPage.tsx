import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, FileText, LogIn, LogOut, Users, Calendar } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Employee {
  id: string;
  name: string;
  email: string | null;
  role_title: string | null;
  department: string | null;
  monthly_salary: string | null;
  status: string;
}

interface AttendanceRow {
  id: string;
  employee_id: string;
  employee_name: string;
  check_in: string | null;
  check_out: string | null;
}

interface LeaveRow {
  id: string;
  employee_name: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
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
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [salary, setSalary] = useState('');

  const createEmployee = useMutation({
    mutationFn: async () =>
      (
        await api.post('/hr/employees', {
          name,
          roleTitle,
          department,
          monthlySalary: salary ? Number(salary) : undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setName('');
      setRoleTitle('');
      setDepartment('');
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

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    createEmployee.mutate();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Team roster, roles, and offer letter generation.</p>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New Employee
        </Button>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <Input placeholder="Role title" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} />
            <Input placeholder="Department" value={department} onChange={(e) => setDepartment(e.target.value)} />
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

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Offer Letter</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={5}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && data?.employees.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={5}>
                  No employees yet.
                </td>
              </tr>
            )}
            {data?.employees.map((emp) => (
              <tr key={emp.id} className="border-b border-surface-border last:border-0">
                <td className="px-4 py-3 text-slate-200">{emp.name}</td>
                <td className="px-4 py-3 text-slate-400">{emp.role_title || '—'}</td>
                <td className="px-4 py-3 text-slate-400">{emp.department || '—'}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-emerald-500/15 px-2 py-1 text-xs text-emerald-400">
                    {emp.status}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => generateOffer.mutate(emp.id)}
                    className="flex items-center gap-1 text-xs text-accent-hover hover:underline"
                  >
                    <FileText size={12} /> Generate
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

function AttendanceTab() {
  const queryClient = useQueryClient();
  const { data: employees } = useEmployees();
  const { data, isLoading } = useQuery<{ attendance: AttendanceRow[] }>({
    queryKey: ['attendance'],
    queryFn: async () => (await api.get('/hr/attendance')).data,
  });

  const checkIn = useMutation({
    mutationFn: async (id: string) => api.post(`/hr/employees/${id}/check-in`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['attendance'] }),
  });
  const checkOut = useMutation({
    mutationFn: async (id: string) => api.post(`/hr/employees/${id}/check-out`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['attendance'] }),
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
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function LeavesTab() {
  const queryClient = useQueryClient();
  const { data: employees } = useEmployees();
  const { data, isLoading } = useQuery<{ leaves: LeaveRow[] }>({
    queryKey: ['leaves'],
    queryFn: async () => (await api.get('/hr/leaves')).data,
  });

  const [employeeId, setEmployeeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const requestLeave = useMutation({
    mutationFn: async () => (await api.post('/hr/leaves', { employeeId, startDate, endDate, reason })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
      setEmployeeId('');
      setStartDate('');
      setEndDate('');
      setReason('');
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: LeaveRow['status'] }) =>
      api.patch(`/hr/leaves/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['leaves'] }),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!employeeId || !startDate || !endDate) return;
    requestLeave.mutate();
  }

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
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
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
          <Input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button type="submit" disabled={requestLeave.isPending}>
            Request
          </Button>
        </form>
      </Card>

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Dates</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={4}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && data?.leaves.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={4}>
                  No leave requests yet.
                </td>
              </tr>
            )}
            {data?.leaves.map((l) => (
              <tr key={l.id} className="border-b border-surface-border last:border-0">
                <td className="px-4 py-3 text-slate-200">{l.employee_name}</td>
                <td className="px-4 py-3 text-slate-400">
                  {new Date(l.start_date).toLocaleDateString('en-IN')} –{' '}
                  {new Date(l.end_date).toLocaleDateString('en-IN')}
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
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function HrPage() {
  const [tab, setTab] = useState<'employees' | 'attendance' | 'leaves'>('employees');
  const TABS = [
    { key: 'employees' as const, label: 'Employees', icon: Users },
    { key: 'attendance' as const, label: 'Attendance', icon: LogIn },
    { key: 'leaves' as const, label: 'Leaves', icon: Calendar },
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

      {tab === 'employees' && <EmployeesTab />}
      {tab === 'attendance' && <AttendanceTab />}
      {tab === 'leaves' && <LeavesTab />}
    </div>
  );
}
