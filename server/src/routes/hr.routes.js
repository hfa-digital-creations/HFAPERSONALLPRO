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
import { requireAuth } from '../middleware/auth.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

export const hrRouter = Router();

hrRouter.use(requireAuth);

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
