import { Router } from 'express';
import multer from 'multer';
import {
  listEmployees,
  getEmployee,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  generateOfferLetter,
  downloadOfferLetter,
  checkIn,
  checkOut,
  listAttendance,
  requestLeave,
  listLeaves,
  updateLeaveStatus,
  deleteLeave,
  listPayrollRuns,
  getPayrollRun,
  createPayrollRun,
  deletePayrollRun,
  downloadPayslip,
  listDepartments,
  createDepartment,
  listBranches,
  createBranch,
  listDesignations,
  createDesignation,
  listEmploymentTypes,
  listEmployeeDocuments,
  uploadEmployeeDocument,
  downloadEmployeeDocument,
  deleteEmployeeDocument,
  listEmployeeEvents,
  getOrgChart,
  listLeaveTypes,
  createLeaveType,
  listHolidays,
  createHoliday,
  deleteHoliday,
  getEmployeeLeaveBalance,
  listShifts,
  createShift,
  requestAttendanceCorrection,
  listAttendanceCorrections,
  updateAttendanceCorrectionStatus,
  getAttendanceReport,
  listSalaryComponents,
  createSalaryComponent,
  getEmployeeSalaryStructure,
  setEmployeeSalaryStructure,
  requestReimbursement,
  listReimbursements,
  downloadReimbursementReceipt,
  updateReimbursementStatus,
  exportPayrollBankTransfer,
} from '../controllers/hr.controller.js';
import {
  listJobOpenings,
  createJobOpening,
  updateJobOpeningStatus,
  listCandidates,
  createCandidate,
  updateCandidateStatus,
  downloadCandidateResume,
  generateCandidateOfferLetter,
  downloadCandidateOfferLetter,
  scheduleInterview,
  listInterviews,
  updateInterviewStatus,
  submitInterviewFeedback,
  listInterviewFeedback,
  convertCandidateToEmployee,
  listOnboardingTasks,
  toggleOnboardingTask,
} from '../controllers/recruitment.controller.js';
import {
  listEmployeeGoals,
  createGoal,
  updateGoal,
  deleteGoal,
  listPerformanceReviews,
  createReview,
  updateReviewStatus,
} from '../controllers/performance.controller.js';
import {
  listAssets,
  createAsset,
  assignAsset,
  returnAsset,
  listEmployeeAssets,
  listAssetHistory,
} from '../controllers/asset.controller.js';
import { getHrDashboard } from '../controllers/dashboard.controller.js';
import { requireAuth } from '../middleware/auth.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

export const hrRouter = Router();

hrRouter.use(requireAuth);

hrRouter.get('/dashboard', getHrDashboard);

hrRouter.get('/departments', listDepartments);
hrRouter.post('/departments', createDepartment);
hrRouter.get('/branches', listBranches);
hrRouter.post('/branches', createBranch);
hrRouter.get('/designations', listDesignations);
hrRouter.post('/designations', createDesignation);
hrRouter.get('/employment-types', listEmploymentTypes);

hrRouter.get('/org-chart', getOrgChart);

hrRouter.get('/employees', listEmployees);
hrRouter.post('/employees', createEmployee);
hrRouter.get('/employees/:id', getEmployee);
hrRouter.patch('/employees/:id', updateEmployee);
hrRouter.delete('/employees/:id', deleteEmployee);
hrRouter.post('/employees/:id/offer-letter', generateOfferLetter);
hrRouter.get('/employees/:id/offer-letter', downloadOfferLetter);
hrRouter.post('/employees/:id/check-in', checkIn);
hrRouter.post('/employees/:id/check-out', checkOut);

hrRouter.get('/employees/:id/documents', listEmployeeDocuments);
hrRouter.post('/employees/:id/documents', upload.single('file'), uploadEmployeeDocument);
hrRouter.get('/employees/documents/:docId/download', downloadEmployeeDocument);
hrRouter.delete('/employees/documents/:docId', deleteEmployeeDocument);

hrRouter.get('/employees/:id/events', listEmployeeEvents);

hrRouter.get('/leave-types', listLeaveTypes);
hrRouter.post('/leave-types', createLeaveType);
hrRouter.get('/holidays', listHolidays);
hrRouter.post('/holidays', createHoliday);
hrRouter.delete('/holidays/:id', deleteHoliday);

hrRouter.get('/employees/:id/leave-balance', getEmployeeLeaveBalance);

hrRouter.get('/shifts', listShifts);
hrRouter.post('/shifts', createShift);

hrRouter.get('/attendance', listAttendance);
hrRouter.get('/attendance/report', getAttendanceReport);
hrRouter.get('/attendance/corrections', listAttendanceCorrections);
hrRouter.post('/attendance/corrections', requestAttendanceCorrection);
hrRouter.patch('/attendance/corrections/:id/status', updateAttendanceCorrectionStatus);
hrRouter.get('/leaves', listLeaves);
hrRouter.post('/leaves', requestLeave);
hrRouter.patch('/leaves/:id/status', updateLeaveStatus);
hrRouter.delete('/leaves/:id', deleteLeave);
hrRouter.get('/salary-components', listSalaryComponents);
hrRouter.post('/salary-components', createSalaryComponent);
hrRouter.get('/employees/:id/salary-structure', getEmployeeSalaryStructure);
hrRouter.put('/employees/:id/salary-structure', setEmployeeSalaryStructure);

hrRouter.get('/reimbursements', listReimbursements);
hrRouter.post('/reimbursements', upload.single('receipt'), requestReimbursement);
hrRouter.get('/reimbursements/:id/receipt', downloadReimbursementReceipt);
hrRouter.patch('/reimbursements/:id/status', updateReimbursementStatus);

hrRouter.get('/payroll/runs', listPayrollRuns);
hrRouter.post('/payroll/runs', createPayrollRun);
hrRouter.get('/payroll/runs/:id', getPayrollRun);
hrRouter.delete('/payroll/runs/:id', deletePayrollRun);
hrRouter.get('/payroll/runs/:id/bank-transfer', exportPayrollBankTransfer);
hrRouter.get('/payroll/payslips/:id/download', downloadPayslip);

hrRouter.get('/job-openings', listJobOpenings);
hrRouter.post('/job-openings', createJobOpening);
hrRouter.patch('/job-openings/:id/status', updateJobOpeningStatus);

hrRouter.get('/candidates', listCandidates);
hrRouter.post('/candidates', upload.single('resume'), createCandidate);
hrRouter.patch('/candidates/:id/status', updateCandidateStatus);
hrRouter.get('/candidates/:id/resume', downloadCandidateResume);
hrRouter.post('/candidates/:id/offer-letter', generateCandidateOfferLetter);
hrRouter.get('/candidates/:id/offer-letter', downloadCandidateOfferLetter);
hrRouter.post('/candidates/:id/convert', convertCandidateToEmployee);

hrRouter.get('/interviews', listInterviews);
hrRouter.post('/interviews', scheduleInterview);
hrRouter.patch('/interviews/:id/status', updateInterviewStatus);
hrRouter.post('/interviews/:id/feedback', submitInterviewFeedback);
hrRouter.get('/interviews/:id/feedback', listInterviewFeedback);

hrRouter.get('/employees/:id/onboarding-tasks', listOnboardingTasks);
hrRouter.patch('/onboarding-tasks/:taskId', toggleOnboardingTask);

hrRouter.get('/employees/:id/goals', listEmployeeGoals);
hrRouter.post('/employees/:id/goals', createGoal);
hrRouter.patch('/goals/:goalId', updateGoal);
hrRouter.delete('/goals/:goalId', deleteGoal);

hrRouter.get('/employees/:id/reviews', listPerformanceReviews);
hrRouter.post('/employees/:id/reviews', createReview);
hrRouter.patch('/reviews/:reviewId/status', updateReviewStatus);

hrRouter.get('/assets', listAssets);
hrRouter.post('/assets', createAsset);
hrRouter.post('/assets/:id/assign', assignAsset);
hrRouter.get('/assets/:id/history', listAssetHistory);
hrRouter.patch('/asset-allocations/:allocationId/return', returnAsset);
hrRouter.get('/employees/:id/assets', listEmployeeAssets);
