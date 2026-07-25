import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { generateReport, REPORT_TYPES } from '../services/metaReports.service.js';
import { generateReportPdfBuffer } from '../services/documents.service.js';
import { toCsv } from '../utils/csv.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const reportQuerySchema = z.object({
  since: isoDate.optional(),
  until: isoDate.optional(),
  groupBy: z.enum(['day', 'week', 'month']).optional(),
  sourceDimension: z.enum(['campaign', 'page', 'form']).optional(),
  adAccountId: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
  search: z.string().trim().max(150).optional(),
});

const REPORT_LABELS = {
  'leads-over-time': 'Leads Over Time',
  'campaign-performance': 'Campaign Performance',
  'employee-performance': 'Employee Performance',
  'conversion-funnel': 'Conversion Funnel',
  'revenue-by-campaign': 'Revenue by Campaign',
  'lead-source-analysis': 'Lead Source Analysis',
  'lead-submissions': 'Lead Submissions',
};

function assertValidType(type) {
  if (!REPORT_TYPES.includes(type)) throw new ApiError(400, `Unknown report type "${type}".`);
}

export const getReport = asyncHandler(async (req, res) => {
  assertValidType(req.params.type);
  const result = await generateReport(req.params.type, reportQuerySchema.parse(req.query));
  res.json(result);
});

export const exportReportCsv = asyncHandler(async (req, res) => {
  assertValidType(req.params.type);
  const result = await generateReport(req.params.type, reportQuerySchema.parse(req.query));
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${req.params.type}-${result.range.since}-to-${result.range.until}.csv"`
  );
  res.send(toCsv(result.columns, result.rows));
});

export const exportReportPdf = asyncHandler(async (req, res) => {
  assertValidType(req.params.type);
  const result = await generateReport(req.params.type, reportQuerySchema.parse(req.query));
  const pdfBuffer = await generateReportPdfBuffer(
    REPORT_LABELS[req.params.type],
    `${result.range.since} to ${result.range.until}`,
    result.columns,
    result.rows,
    result.summary
  );
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${req.params.type}-${result.range.since}-to-${result.range.until}.pdf"`
  );
  res.send(pdfBuffer);
});
