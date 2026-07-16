import { Router } from 'express';
import {
  listEmployees,
  createEmployee,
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
} from '../controllers/hr.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const hrRouter = Router();

hrRouter.use(requireAuth);
hrRouter.get('/employees', listEmployees);
hrRouter.post('/employees', createEmployee);
hrRouter.delete('/employees/:id', deleteEmployee);
hrRouter.post('/employees/:id/offer-letter', generateOfferLetter);
hrRouter.get('/employees/:id/offer-letter', downloadOfferLetter);
hrRouter.post('/employees/:id/check-in', checkIn);
hrRouter.post('/employees/:id/check-out', checkOut);
hrRouter.get('/attendance', listAttendance);
hrRouter.get('/leaves', listLeaves);
hrRouter.post('/leaves', requestLeave);
hrRouter.patch('/leaves/:id/status', updateLeaveStatus);
hrRouter.delete('/leaves/:id', deleteLeave);
hrRouter.get('/payroll/runs', listPayrollRuns);
hrRouter.post('/payroll/runs', createPayrollRun);
hrRouter.get('/payroll/runs/:id', getPayrollRun);
hrRouter.delete('/payroll/runs/:id', deletePayrollRun);
hrRouter.get('/payroll/payslips/:id/download', downloadPayslip);
