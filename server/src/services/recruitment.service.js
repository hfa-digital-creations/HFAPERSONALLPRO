import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';
import { getObjectBuffer } from './storage.service.js';
import { generateOfferLetterFiles } from './documents.service.js';
import { sendEmail } from './email.service.js';

// A candidate matching the job's requirements passes threshold; below
// it stays in 'applied' for a human to review manually rather than
// being silently rejected — AI screens in, it never screens out on its
// own (mirrors the project-task spec's own "AI generates, admin
// decides" stance elsewhere in this build).
const SCREENING_PASS_THRESHOLD = 65;

// Called right after a candidate (with a resume) is created — reads the
// resume natively via Gemini and, if it clears the bar, advances
// applied -> screening automatically (spec section 9: "if a candidate
// meets the required criteria, the system should proceed with the next
// recruitment step"). Best-effort: a screening failure never blocks the
// candidate record that already exists, same "enrichment step never
// breaks the core action" stance as the rest of this app's AI hooks.
export async function screenCandidateResume(candidateId) {
  const { rows } = await query(
    `SELECT c.*, jo.description AS job_description, jo.title AS job_title
     FROM candidates c JOIN job_openings jo ON jo.id = c.job_opening_id
     WHERE c.id = $1`,
    [candidateId]
  );
  const candidate = rows[0];
  if (!candidate || !candidate.resume_object_key) return null;

  const provider = getAiProvider();
  if (provider.name !== 'gemini') return null;

  const jobDescription = candidate.job_description || `Role: ${candidate.job_title}`;
  const buffer = await getObjectBuffer(candidate.resume_object_key);
  const result = await provider.screenResume(buffer.toString('base64'), jobDescription);
  if (!result) return null;

  await query(
    `UPDATE candidates SET screening_score = $2, screening_notes = $3 WHERE id = $1`,
    [candidateId, result.score ?? null, result.reasoning || null]
  );

  if (result.matches && Number(result.score) >= SCREENING_PASS_THRESHOLD && candidate.status === 'applied') {
    await query(`UPDATE candidates SET status = 'screening' WHERE id = $1`, [candidateId]);
  }

  return result;
}

// Called when an interview's feedback comes in as a real human
// 'hire' recommendation (server/src/controllers/recruitment.controller.js
// #submitInterviewFeedback) — the human interview decision is the
// "configured requirement" being satisfied here, deliberately NOT an AI
// judgment call on its own; automating the hire/no-hire decision itself
// was explicitly out of scope (see this function's own caller comment).
// Generates the real offer letter PDF (reusing the existing renderer
// unchanged) and emails it if the candidate has an email on file.
export async function generateAndSendOfferLetter(candidateId, { startDate } = {}) {
  const { rows } = await query(
    `SELECT c.*, jo.title AS job_title, d.name AS department_name
     FROM candidates c
     JOIN job_openings jo ON jo.id = c.job_opening_id
     LEFT JOIN departments d ON d.id = jo.department_id
     WHERE c.id = $1`,
    [candidateId]
  );
  const candidate = rows[0];
  if (!candidate) return { status: 'not_found' };

  const offerSubject = {
    id: candidate.id,
    name: candidate.name,
    role_title: candidate.job_title,
    department: candidate.department_name,
    joined_on: startDate || new Date().toISOString().slice(0, 10),
    monthly_salary: candidate.proposed_salary,
  };
  const { pdfPath } = await generateOfferLetterFiles(offerSubject);

  await query(`UPDATE candidates SET status = 'offer' WHERE id = $1`, [candidateId]);

  if (!candidate.email) {
    return { status: 'generated_no_email', pdfPath };
  }

  const buffer = await getObjectBuffer(pdfPath);
  const emailResult = await sendEmail({
    to: candidate.email,
    subject: `Offer Letter — ${candidate.job_title} at HFA Digital Creations`,
    text: `Hi ${candidate.name},\n\nCongratulations! We're delighted to offer you the ${candidate.job_title} position. Please find your offer letter attached.\n\nWe look forward to having you on the team.\n\n— HFA Digital Creations`,
    attachments: [{ filename: `offer-letter-${candidate.name.replace(/\s+/g, '-')}.pdf`, content: buffer }],
  });

  return { status: emailResult.sent ? 'sent' : 'generated_send_failed', pdfPath, emailReason: emailResult.reason };
}
