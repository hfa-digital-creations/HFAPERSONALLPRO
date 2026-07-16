import { generateCeoDigest } from '../services/ceoMode.service.js';
import {
  createQuotation,
  listPipelineSummary,
  createDealAction,
  convertQuotationToInvoiceAction,
  dealToProposalAction,
  createProjectAction,
  createTaskInProjectAction,
  listOverdueTasks,
  summarizeProjectProgress,
  listPendingQuotations,
  listPendingInvoices,
  generateSocialContent,
} from './actionLogic.js';

/**
 * Lightweight intent router for the CEO Agent's example flows from the
 * product spec ("Create quotation for AM Properties.", "Show pending
 * quotations."). This is now specifically the fallback path for the `stub`
 * AI provider (no tool-calling capability, used when Ollama isn't running)
 * — the `ollama` provider goes through the real tool-calling orchestrator
 * (server/src/ai-engine/orchestrator.js + tools/) instead, which handles
 * arbitrary phrasing and isn't limited to these fixed patterns. The action
 * bodies themselves live in actionLogic.js and are shared by both paths.
 */
const CREATE_QUOTATION_RE = /create\s+(?:a\s+)?(?:quotation|proposal)\s+for\s+(.+?)[.!?]*$/i;
const PENDING_QUOTATIONS_RE = /(?:show|list).*pending.*(?:quotation|proposal)/i;
const PENDING_INVOICES_RE = /(?:show|list).*pending.*invoice/i;
const GENERATE_CONTENT_RE =
  /generate\s+(?:an?\s+)?(instagram|facebook|linkedin)?\s*(reel|post|caption|carousel)\s*(?:for|about)?\s*(.+?)?[.!?]*$/i;
const CEO_MODE_RE = /how('?s| is)\s+(my|the|our)\s+(company|business)\s+doing|business\s+overview|company\s+overview/i;
const PIPELINE_SUMMARY_RE =
  /(?:show|what'?s?)\s+(?:my|the|our)\s+(?:sales\s+)?pipeline|(?:show|list)\s+(?:my\s+)?open\s+deals|how\s+many\s+(?:open\s+)?deals/i;
const CREATE_DEAL_RE =
  /(?:create|add|log)\s+(?:a\s+)?deal\s+for\s+(.+?)\s+worth\s+(?:rs\.?|₹|inr)?\s*([\d,]+(?:\.\d+)?)[.!?]*$/i;
const CONVERT_QUOTATION_RE =
  /convert\s+(?:the\s+)?(?:quotation|proposal)\s+for\s+(.+?)\s+(?:to|into)\s+(?:an\s+)?invoice[.!?]*$/i;
const DEAL_TO_PROPOSAL_RE = /turn\s+(?:the\s+)?deal\s+(.+?)\s+into\s+a\s+proposal[.!?]*$/i;
const CREATE_PROJECT_RE = /create\s+a\s+(.+?)\s+project\s+for\s+(.+?)[.!?]*$/i;
const CREATE_TASK_RE = /(?:create|add)\s+a\s+task\s+(?:called\s+|titled\s+)?["']?(.+?)["']?\s+(?:in|to)\s+(?:the\s+)?project\s+(.+?)[.!?]*$/i;
const OVERDUE_TASKS_RE = /(?:show|list|what).*overdue\s+tasks/i;
const PROJECT_PROGRESS_RE =
  /summarize\s+(?:today'?s\s+)?project\s+progress|project\s+progress\s+summary|how\s+is\s+(?:the\s+)?project\s+(.+?)\s+doing[.!?]*$/i;

export async function tryHandleAction(message, userId) {
  const createTaskMatch = CREATE_TASK_RE.exec(message);
  if (createTaskMatch) {
    return createTaskInProjectAction(createTaskMatch[1].trim(), createTaskMatch[2].trim(), userId);
  }
  const createProjectMatch = CREATE_PROJECT_RE.exec(message);
  if (createProjectMatch) {
    return createProjectAction(createProjectMatch[1].trim(), createProjectMatch[2].trim(), userId);
  }
  if (OVERDUE_TASKS_RE.test(message)) {
    return listOverdueTasks();
  }
  const progressMatch = PROJECT_PROGRESS_RE.exec(message);
  if (progressMatch) {
    return summarizeProjectProgress(progressMatch[1]?.trim());
  }
  const dealToProposalMatch = DEAL_TO_PROPOSAL_RE.exec(message);
  if (dealToProposalMatch) {
    return dealToProposalAction(dealToProposalMatch[1].trim(), userId);
  }
  const convertQuotationMatch = CONVERT_QUOTATION_RE.exec(message);
  if (convertQuotationMatch) {
    return convertQuotationToInvoiceAction(convertQuotationMatch[1].trim(), userId);
  }
  const createDealMatch = CREATE_DEAL_RE.exec(message);
  if (createDealMatch) {
    return createDealAction(createDealMatch[1].trim(), createDealMatch[2], userId);
  }
  if (PIPELINE_SUMMARY_RE.test(message)) {
    return listPipelineSummary();
  }
  const createMatch = CREATE_QUOTATION_RE.exec(message);
  if (createMatch) {
    return createQuotation(createMatch[1].trim(), userId);
  }
  if (PENDING_QUOTATIONS_RE.test(message)) {
    return listPendingQuotations();
  }
  if (PENDING_INVOICES_RE.test(message)) {
    return listPendingInvoices();
  }
  const contentMatch = GENERATE_CONTENT_RE.exec(message);
  if (contentMatch) {
    return generateSocialContent(contentMatch[1], contentMatch[3], userId);
  }
  if (CEO_MODE_RE.test(message)) {
    const { digest } = await generateCeoDigest();
    return { content: digest };
  }
  return null;
}
