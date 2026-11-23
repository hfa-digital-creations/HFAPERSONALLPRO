import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { generateOfferLetterFiles } from '../services/documents.service.js';
import { streamObjectToResponse, uploadBuffer } from '../services/storage.service.js';
import { screenCandidateResume, generateAndSendOfferLetter } from '../services/recruitment.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

// Default onboarding checklist seeded on conversion — editable/completable,
// same "editable default, not a fabricated policy" stance as every other
// seeded list in this HRMS arc (leave types, shifts, salary components).
const DEFAULT_ONBOARDING_TASKS = [
  'Collect signed offer letter',
  'Create company email',
  'Assign IT assets',
  'Complete department orientation',
  'Add to payroll',
];

// --- Job openings ---

export const listJobOpenings = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT jo.*, d.name AS department_name, des.title AS designation_title, et.name AS employment_type_name,
       (SELECT COUNT(*)::int FROM candidates c WHERE c.job_opening_id = jo.id) AS candidate_count
     FROM job_openings jo
     LEFT JOIN departments d ON d.id = jo.department_id
     LEFT JOIN designations des ON des.id = jo.designation_id
     LEFT JOIN employment_types et ON et.id = jo.employment_type_id
     ORDER BY jo.created_at DESC`
  );
  res.json({ jobOpenings: rows });
});

const jobOpeningSchema = z.object({
  title: z.string().min(1).max(150),
  departmentId: z.string().uuid().optional(),
  designationId: z.string().uuid().optional(),
  employmentTypeId: z.string().uuid().optional(),
  description: z.string().optional(),
  openingsCount: z.number().int().positive().optional(),
});

export const createJobOpening = asyncHandler(async (req, res) => {
  const body = jobOpeningSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO job_openings (title, department_id, designation_id, employment_type_id, description, openings_count, created_by)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6, 1), $7) RETURNING *`,
    [
      body.title,
      body.departmentId || null,
      body.designationId || null,
      body.employmentTypeId || null,
      body.description || null,
      body.openingsCount,
      req.user.id,
    ]
  );
  res.status(201).json({ jobOpening: rows[0] });
});

export const updateJobOpeningStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['open', 'on_hold', 'closed']) }).parse(req.body);
  const { rows } = await query('UPDATE job_openings SET status = $2 WHERE id = $1 RETURNING *', [req.params.id, status]);
  if (!rows[0]) throw new ApiError(404, 'Job opening not found');
  res.json({ jobOpening: rows[0] });
});

// --- Candidates ---

export const listCandidates = asyncHandler(async (req, res) => {
  const { jobOpeningId } = z.object({ jobOpeningId: z.string().uuid().optional() }).parse(req.query);
  const { rows } = await query(
    `SELECT c.*, jo.title AS job_opening_title
     FROM candidates c
     JOIN job_openings jo ON jo.id = c.job_opening_id
     WHERE ($1::uuid IS NULL OR c.job_opening_id = $1)
     ORDER BY c.created_at DESC`,
    [jobOpeningId || null]
  );
  res.json({ candidates: rows });
});

const candidateSchema = z.object({
  jobOpeningId: z.string().uuid(),
  name: z.string().min(1).max(150),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().max(20).optional(),
  proposedSalary: z.coerce.number().positive().optional(),
});

export const createCandidate = asyncHandler(async (req, res) => {
  const body = candidateSchema.parse(req.body);

  let resumeObjectKey = null;
  let resumeFileName = null;
  if (req.file) {
    resumeObjectKey = `hr/resumes/${Date.now()}-${req.file.originalname}`;
    resumeFileName = req.file.originalname;
    await uploadBuffer(resumeObjectKey, req.file.buffer, req.file.mimetype);
  }

  const { rows } = await query(
    `INSERT INTO candidates (job_opening_id, name, email, phone, resume_object_key, resume_file_name, proposed_salary)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [body.jobOpeningId, body.name, body.email || null, body.phone || null, resumeObjectKey, resumeFileName, body.proposedSalary || null]
  );
  const candidate = rows[0];

  // Fire-and-forget — a screening failure must never block the candidate
  // record that already exists (same stance as every other AI-enrichment
  // hook in this app). Not awaited: Gemini reading a real PDF takes a
  // few seconds, no reason to hold the create-candidate request open.
  if (resumeObjectKey) {
    screenCandidateResume(candidate.id).catch((err) => console.error('[recruitment] resume screening failed:', err.message));
  }

  res.status(201).json({ candidate });
});

export const updateCandidateStatus = asyncHandler(async (req, res) => {
  const { status } = z
    .object({ status: z.enum(['applied', 'screening', 'interview', 'offer', 'hired', 'rejected']) })
    .parse(req.body);
  const { rows } = await query('UPDATE candidates SET status = $2 WHERE id = $1 RETURNING *', [req.params.id, status]);
  if (!rows[0]) throw new ApiError(404, 'Candidate not found');
  res.json({ candidate: rows[0] });
});

export const downloadCandidateResume = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM candidates WHERE id = $1', [req.params.id]);
  const candidate = rows[0];
  if (!candidate || !candidate.resume_object_key) throw new ApiError(404, 'No resume on file for this candidate');

  await streamObjectToResponse(candidate.resume_object_key, res, {
    filename: candidate.resume_file_name || `resume-${candidate.id.slice(0, 8)}`,
    contentType: 'application/octet-stream',
  });
});

// Reuses the existing employee offer-letter PDF renderer unchanged —
// generateOfferLetterFiles is duck-typed against
// {id, name, role_title, department, joined_on, monthly_salary}, not
// literally an `employees` row, so a candidate object built from the
// job opening's title/department fits it directly.
export const generateCandidateOfferLetter = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT c.*, jo.title AS job_title, d.name AS department_name
     FROM candidates c
     JOIN job_openings jo ON jo.id = c.job_opening_id
     LEFT JOIN departments d ON d.id = jo.department_id
     WHERE c.id = $1`,
    [req.params.id]
  );
  const candidate = rows[0];
  if (!candidate) throw new ApiError(404, 'Candidate not found');

  const { startDate } = z.object({ startDate: z.string().optional() }).parse(req.body);
  const offerSubject = {
    id: candidate.id,
    name: candidate.name,
    role_title: candidate.job_title,
    department: candidate.department_name,
    joined_on: startDate || new Date().toISOString().slice(0, 10),
    monthly_salary: candidate.proposed_salary,
  };

  const { pdfPath } = await generateOfferLetterFiles(offerSubject);
  res.json({ pdfPath });
});

export const downloadCandidateOfferLetter = asyncHandler(async (req, res) => {
  await streamObjectToResponse(`hr/offer-${req.params.id}.pdf`, res, {
    filename: `offer-letter-${req.params.id}.pdf`,
    contentType: 'application/pdf',
  });
});

// --- Interviews ---

const interviewSchema = z.object({
  candidateId: z.string().uuid(),
  scheduledAt: z.string(),
  mode: z.enum(['in_person', 'video', 'phone']).optional(),
  panel: z.string().optional(),
});

export const scheduleInterview = asyncHandler(async (req, res) => {
  const body = interviewSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO interviews (candidate_id, scheduled_at, mode, panel) VALUES ($1, $2, COALESCE($3, 'video'), $4) RETURNING *`,
    [body.candidateId, body.scheduledAt, body.mode, body.panel || null]
  );
  res.status(201).json({ interview: rows[0] });
});

export const listInterviews = asyncHandler(async (req, res) => {
  const { candidateId } = z.object({ candidateId: z.string().uuid().optional() }).parse(req.query);
  const { rows } = await query(
    `SELECT i.*, c.name AS candidate_name
     FROM interviews i
     JOIN candidates c ON c.id = i.candidate_id
     WHERE ($1::uuid IS NULL OR i.candidate_id = $1)
     ORDER BY i.scheduled_at ASC`,
    [candidateId || null]
  );
  res.json({ interviews: rows });
});

export const updateInterviewStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['scheduled', 'completed', 'cancelled']) }).parse(req.body);
  const { rows } = await query('UPDATE interviews SET status = $2 WHERE id = $1 RETURNING *', [req.params.id, status]);
  if (!rows[0]) throw new ApiError(404, 'Interview not found');
  res.json({ interview: rows[0] });
});

const feedbackSchema = z.object({
  interviewerName: z.string().min(1).max(150),
  rating: z.number().int().min(1).max(5).optional(),
  recommendation: z.enum(['hire', 'no_hire', 'maybe']).optional(),
  notes: z.string().optional(),
});

// The human interviewer's real 'hire' recommendation is the "configured
// requirement" spec section 9 means — automatically generates and emails
// the offer letter the moment that judgment is recorded, instead of
// requiring the separate manual "Generate Offer Letter" click this
// module already had. Deliberately never automates the hire/no-hire
// decision itself, only the paperwork that follows a real one.
export const submitInterviewFeedback = asyncHandler(async (req, res) => {
  const body = feedbackSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO interview_feedback (interview_id, interviewer_name, rating, recommendation, notes)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.params.id, body.interviewerName, body.rating || null, body.recommendation || null, body.notes || null]
  );
  const feedback = rows[0];

  let offerTriggered = false;
  if (body.recommendation === 'hire') {
    const { rows: interviewRows } = await query('SELECT candidate_id FROM interviews WHERE id = $1', [req.params.id]);
    const candidateId = interviewRows[0]?.candidate_id;
    if (candidateId) {
      offerTriggered = true;
      generateAndSendOfferLetter(candidateId).catch((err) =>
        console.error('[recruitment] auto offer-letter generation failed:', err.message)
      );
    }
  }

  res.status(201).json({ feedback, offerTriggered });
});

export const listInterviewFeedback = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM interview_feedback WHERE interview_id = $1 ORDER BY created_at DESC', [
    req.params.id,
  ]);
  res.json({ feedback: rows });
});

// --- Offer -> onboarding bridge ---

export const convertCandidateToEmployee = asyncHandler(async (req, res) => {
  const { rows: candidateRows } = await query(
    `SELECT c.*, jo.title AS job_title, jo.department_id, jo.designation_id, jo.employment_type_id
     FROM candidates c JOIN job_openings jo ON jo.id = c.job_opening_id
     WHERE c.id = $1`,
    [req.params.id]
  );
  const candidate = candidateRows[0];
  if (!candidate) throw new ApiError(404, 'Candidate not found');
  if (candidate.converted_employee_id) throw new ApiError(409, 'This candidate has already been converted to an employee.');

  const employee = await withTransaction(async (client) => {
    const { rows: codeRows } = await client.query(
      `SELECT 'EMP-' || LPAD(nextval('employee_code_seq')::text, 4, '0') AS code`
    );
    const { rows: empRows } = await client.query(
      `INSERT INTO employees (employee_code, name, email, department_id, designation_id, employment_type_id, monthly_salary, joined_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_DATE) RETURNING *`,
      [
        codeRows[0].code,
        candidate.name,
        candidate.email,
        candidate.department_id,
        candidate.designation_id,
        candidate.employment_type_id,
        candidate.proposed_salary,
      ]
    );
    const employee = empRows[0];

    await client.query(
      `INSERT INTO employee_events (employee_id, event_type, description, created_by) VALUES ($1, 'joined', $2, $3)`,
      [employee.id, `${employee.name} joined the company (hired via ${candidate.job_title}).`, req.user.id]
    );

    await client.query('UPDATE candidates SET status = $2, converted_employee_id = $3 WHERE id = $1', [
      candidate.id,
      'hired',
      employee.id,
    ]);

    for (const task of DEFAULT_ONBOARDING_TASKS) {
      await client.query('INSERT INTO onboarding_tasks (employee_id, task) VALUES ($1, $2)', [employee.id, task]);
    }

    return employee;
  });

  res.status(201).json({ employee });
});

// --- Onboarding checklist ---

export const listOnboardingTasks = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM onboarding_tasks WHERE employee_id = $1 ORDER BY created_at ASC', [
    req.params.id,
  ]);
  res.json({ tasks: rows });
});

export const toggleOnboardingTask = asyncHandler(async (req, res) => {
  const { isDone } = z.object({ isDone: z.boolean() }).parse(req.body);
  const { rows } = await query('UPDATE onboarding_tasks SET is_done = $2 WHERE id = $1 RETURNING *', [
    req.params.taskId,
    isDone,
  ]);
  if (!rows[0]) throw new ApiError(404, 'Onboarding task not found');
  res.json({ task: rows[0] });
});
