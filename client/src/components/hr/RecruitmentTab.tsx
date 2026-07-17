import { Fragment, type FormEvent, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Users, CalendarClock, Download, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useDepartments, useDesignations, useEmploymentTypes } from '@/hooks/useHrLookups';

interface JobOpening {
  id: string;
  title: string;
  department_name: string | null;
  designation_title: string | null;
  employment_type_name: string | null;
  openings_count: number;
  status: 'open' | 'on_hold' | 'closed';
  candidate_count: number;
}

interface Candidate {
  id: string;
  job_opening_id: string;
  job_opening_title: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: 'applied' | 'screening' | 'interview' | 'offer' | 'hired' | 'rejected';
  proposed_salary: string | null;
  resume_object_key: string | null;
  converted_employee_id: string | null;
}

interface Interview {
  id: string;
  candidate_id: string;
  candidate_name: string;
  scheduled_at: string;
  mode: 'in_person' | 'video' | 'phone';
  panel: string | null;
  status: 'scheduled' | 'completed' | 'cancelled';
}

const CANDIDATE_STATUSES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'] as const;

function useJobOpenings() {
  return useQuery<{ jobOpenings: JobOpening[] }>({
    queryKey: ['hr-job-openings'],
    queryFn: async () => (await api.get('/hr/job-openings')).data,
  });
}

function JobOpeningsPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useJobOpenings();
  const { data: departments } = useDepartments();
  const { data: designations } = useDesignations();
  const { data: employmentTypes } = useEmploymentTypes();

  const [title, setTitle] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [designationId, setDesignationId] = useState('');
  const [employmentTypeId, setEmploymentTypeId] = useState('');
  const [openingsCount, setOpeningsCount] = useState('1');

  const createOpening = useMutation({
    mutationFn: async () =>
      (
        await api.post('/hr/job-openings', {
          title,
          departmentId: departmentId || undefined,
          designationId: designationId || undefined,
          employmentTypeId: employmentTypeId || undefined,
          openingsCount: Number(openingsCount) || 1,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-job-openings'] });
      setTitle('');
      setDepartmentId('');
      setDesignationId('');
      setEmploymentTypeId('');
      setOpeningsCount('1');
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: JobOpening['status'] }) =>
      api.patch(`/hr/job-openings/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['hr-job-openings'] }),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    createOpening.mutate();
  }

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
          <Input placeholder="Job title" value={title} onChange={(e) => setTitle(e.target.value)} required />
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
            value={employmentTypeId}
            onChange={(e) => setEmploymentTypeId(e.target.value)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="">Employment Type</option>
            {employmentTypes?.employmentTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Input type="number" placeholder="Openings" value={openingsCount} onChange={(e) => setOpeningsCount(e.target.value)} />
          <Button type="submit" disabled={createOpening.isPending}>
            Post Opening
          </Button>
        </form>
      </Card>

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Openings</th>
              <th className="px-4 py-3">Candidates</th>
              <th className="px-4 py-3">Status</th>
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
            {!isLoading && data?.jobOpenings.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={5}>
                  No job openings yet.
                </td>
              </tr>
            )}
            {data?.jobOpenings.map((jo) => (
              <tr key={jo.id} className="border-b border-surface-border last:border-0">
                <td className="px-4 py-3 text-slate-200">{jo.title}</td>
                <td className="px-4 py-3 text-slate-400">{jo.department_name || '—'}</td>
                <td className="px-4 py-3 text-slate-400">{jo.openings_count}</td>
                <td className="px-4 py-3 text-slate-400">{jo.candidate_count}</td>
                <td className="px-4 py-3">
                  <select
                    value={jo.status}
                    onChange={(e) => updateStatus.mutate({ id: jo.id, status: e.target.value as JobOpening['status'] })}
                    className="rounded-full border-0 bg-surface-border px-2 py-1 text-xs text-slate-200"
                  >
                    {(['open', 'on_hold', 'closed'] as const).map((s) => (
                      <option key={s} value={s}>
                        {s.replace('_', ' ')}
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

function CandidatesPanel() {
  const queryClient = useQueryClient();
  const { data: openings } = useJobOpenings();
  const { data, isLoading } = useQuery<{ candidates: Candidate[] }>({
    queryKey: ['hr-candidates'],
    queryFn: async () => (await api.get('/hr/candidates')).data,
  });

  const [jobOpeningId, setJobOpeningId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [proposedSalary, setProposedSalary] = useState('');
  const [resume, setResume] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const createCandidate = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append('jobOpeningId', jobOpeningId);
      formData.append('name', name);
      if (email) formData.append('email', email);
      if (phone) formData.append('phone', phone);
      if (proposedSalary) formData.append('proposedSalary', proposedSalary);
      if (resume) formData.append('resume', resume);
      return (await api.post('/hr/candidates', formData, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['hr-job-openings'] });
      setJobOpeningId('');
      setName('');
      setEmail('');
      setPhone('');
      setProposedSalary('');
      setResume(null);
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Candidate['status'] }) =>
      api.patch(`/hr/candidates/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['hr-candidates'] }),
  });

  const generateOffer = useMutation({
    mutationFn: async (id: string) => (await api.post(`/hr/candidates/${id}/offer-letter`)).data,
    onSuccess: (_data, id) => {
      const candidate = data?.candidates.find((c) => c.id === id);
      downloadFile(`/hr/candidates/${id}/offer-letter`, `offer-letter-${candidate?.name || id}.pdf`);
    },
  });

  const convertToEmployee = useMutation({
    mutationFn: async (id: string) => (await api.post(`/hr/candidates/${id}/convert`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
  });

  async function handleConvert(candidate: Candidate) {
    if (
      await confirmAction({
        title: 'Convert to employee?',
        message: `"${candidate.name}" will become a real employee record with a default onboarding checklist. This cannot be undone.`,
        confirmLabel: 'Convert',
        danger: true,
      })
    ) {
      convertToEmployee.mutate(candidate.id);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!jobOpeningId || !name.trim()) return;
    createCandidate.mutate();
  }

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
          <select
            value={jobOpeningId}
            onChange={(e) => setJobOpeningId(e.target.value)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            required
          >
            <option value="">Job Opening</option>
            {openings?.jobOpenings.map((jo) => (
              <option key={jo.id} value={jo.id}>
                {jo.title}
              </option>
            ))}
          </select>
          <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Input type="number" placeholder="Proposed salary" value={proposedSalary} onChange={(e) => setProposedSalary(e.target.value)} />
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => setResume(e.target.files?.[0] || null)}
          />
          <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
            {resume ? resume.name.slice(0, 12) : 'Resume'}
          </Button>
          <Button type="submit" disabled={createCandidate.isPending} className="sm:col-span-6">
            Add Candidate
          </Button>
        </form>
      </Card>

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Opening</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"></th>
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
            {!isLoading && data?.candidates.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={5}>
                  No candidates yet.
                </td>
              </tr>
            )}
            {data?.candidates.map((c) => (
              <tr key={c.id} className="border-b border-surface-border last:border-0">
                <td className="px-4 py-3 text-slate-200">
                  {c.name}
                  {c.resume_object_key && (
                    <button
                      onClick={() => downloadFile(`/hr/candidates/${c.id}/resume`, `resume-${c.name}`)}
                      className="ml-2 text-accent-hover hover:underline"
                    >
                      <Download size={12} className="inline" />
                    </button>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-400">{c.job_opening_title}</td>
                <td className="px-4 py-3 text-slate-400">{c.email || c.phone || '—'}</td>
                <td className="px-4 py-3">
                  <select
                    value={c.status}
                    onChange={(e) => updateStatus.mutate({ id: c.id, status: e.target.value as Candidate['status'] })}
                    disabled={!!c.converted_employee_id}
                    className="rounded-full border-0 bg-surface-border px-2 py-1 text-xs text-slate-200 disabled:opacity-50"
                  >
                    {CANDIDATE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => generateOffer.mutate(c.id)}
                      className="flex items-center gap-1 text-xs text-accent-hover hover:underline"
                    >
                      <FileText size={12} /> Offer
                    </button>
                    {c.converted_employee_id ? (
                      <span className="text-xs text-emerald-400">Hired</span>
                    ) : (
                      (c.status === 'offer' || c.status === 'hired') && (
                        <button
                          onClick={() => handleConvert(c)}
                          disabled={convertToEmployee.isPending}
                          className="text-xs text-accent-hover hover:underline"
                        >
                          Convert to Employee
                        </button>
                      )
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function InterviewsPanel() {
  const queryClient = useQueryClient();
  const { data: candidates } = useQuery<{ candidates: Candidate[] }>({
    queryKey: ['hr-candidates'],
    queryFn: async () => (await api.get('/hr/candidates')).data,
  });
  const { data, isLoading } = useQuery<{ interviews: Interview[] }>({
    queryKey: ['hr-interviews'],
    queryFn: async () => (await api.get('/hr/interviews')).data,
  });

  const [candidateId, setCandidateId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [mode, setMode] = useState<Interview['mode']>('video');
  const [panel, setPanel] = useState('');
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const [interviewerName, setInterviewerName] = useState('');
  const [rating, setRating] = useState('5');
  const [recommendation, setRecommendation] = useState<'hire' | 'no_hire' | 'maybe'>('hire');
  const [notes, setNotes] = useState('');

  const scheduleInterview = useMutation({
    mutationFn: async () =>
      (await api.post('/hr/interviews', { candidateId, scheduledAt, mode, panel: panel || undefined })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-interviews'] });
      setCandidateId('');
      setScheduledAt('');
      setMode('video');
      setPanel('');
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Interview['status'] }) =>
      api.patch(`/hr/interviews/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['hr-interviews'] }),
  });

  const submitFeedback = useMutation({
    mutationFn: async (interviewId: string) =>
      (
        await api.post(`/hr/interviews/${interviewId}/feedback`, {
          interviewerName,
          rating: Number(rating),
          recommendation,
          notes: notes || undefined,
        })
      ).data,
    onSuccess: () => {
      setFeedbackFor(null);
      setInterviewerName('');
      setRating('5');
      setRecommendation('hire');
      setNotes('');
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!candidateId || !scheduledAt) return;
    scheduleInterview.mutate();
  }

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
          <select
            value={candidateId}
            onChange={(e) => setCandidateId(e.target.value)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            required
          >
            <option value="">Candidate</option>
            {candidates?.candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} required />
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as Interview['mode'])}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="video">Video</option>
            <option value="in_person">In Person</option>
            <option value="phone">Phone</option>
          </select>
          <Input placeholder="Panel (names)" value={panel} onChange={(e) => setPanel(e.target.value)} />
          <Button type="submit" disabled={scheduleInterview.isPending}>
            Schedule
          </Button>
        </form>
      </Card>

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Candidate</th>
              <th className="px-4 py-3">When</th>
              <th className="px-4 py-3">Mode</th>
              <th className="px-4 py-3">Panel</th>
              <th className="px-4 py-3">Status</th>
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
            {!isLoading && data?.interviews.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={6}>
                  No interviews scheduled.
                </td>
              </tr>
            )}
            {data?.interviews.map((iv) => (
              <Fragment key={iv.id}>
                <tr className="border-b border-surface-border last:border-0">
                  <td className="px-4 py-3 text-slate-200">{iv.candidate_name}</td>
                  <td className="px-4 py-3 text-slate-400">{new Date(iv.scheduled_at).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3 text-slate-400">{iv.mode.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-slate-400">{iv.panel || '—'}</td>
                  <td className="px-4 py-3">
                    <select
                      value={iv.status}
                      onChange={(e) => updateStatus.mutate({ id: iv.id, status: e.target.value as Interview['status'] })}
                      className="rounded-full border-0 bg-surface-border px-2 py-1 text-xs text-slate-200"
                    >
                      {(['scheduled', 'completed', 'cancelled'] as const).map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => setFeedbackFor(feedbackFor === iv.id ? null : iv.id)}
                      className="text-xs text-accent-hover hover:underline"
                    >
                      {feedbackFor === iv.id ? 'Cancel' : 'Add Feedback'}
                    </button>
                  </td>
                </tr>
                {feedbackFor === iv.id && (
                  <tr className="border-b border-surface-border last:border-0">
                    <td colSpan={6} className="bg-surface px-4 py-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                        <Input
                          placeholder="Interviewer name"
                          value={interviewerName}
                          onChange={(e) => setInterviewerName(e.target.value)}
                        />
                        <select
                          value={rating}
                          onChange={(e) => setRating(e.target.value)}
                          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
                        >
                          {[5, 4, 3, 2, 1].map((r) => (
                            <option key={r} value={r}>
                              {r} / 5
                            </option>
                          ))}
                        </select>
                        <select
                          value={recommendation}
                          onChange={(e) => setRecommendation(e.target.value as 'hire' | 'no_hire' | 'maybe')}
                          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
                        >
                          <option value="hire">Hire</option>
                          <option value="maybe">Maybe</option>
                          <option value="no_hire">No Hire</option>
                        </select>
                        <Input placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
                        <Button
                          onClick={() => submitFeedback.mutate(iv.id)}
                          disabled={!interviewerName.trim() || submitFeedback.isPending}
                        >
                          Save Feedback
                        </Button>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function RecruitmentTab() {
  const [subTab, setSubTab] = useState<'openings' | 'candidates' | 'interviews'>('openings');
  const SUB_TABS = [
    { key: 'openings' as const, label: 'Job Openings', icon: Briefcase },
    { key: 'candidates' as const, label: 'Candidates', icon: Users },
    { key: 'interviews' as const, label: 'Interviews', icon: CalendarClock },
  ];

  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b border-surface-border">
        {SUB_TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setSubTab(key)}
            className={`flex items-center gap-2 border-b-2 px-3 py-2 text-xs ${
              subTab === key ? 'border-accent text-slate-100' : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>

      {subTab === 'openings' && <JobOpeningsPanel />}
      {subTab === 'candidates' && <CandidatesPanel />}
      {subTab === 'interviews' && <InterviewsPanel />}
    </div>
  );
}
