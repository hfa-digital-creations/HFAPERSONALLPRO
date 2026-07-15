import { Router } from 'express';
import {
  listEmployees,
  createEmployee,
  generateOfferLetter,
  downloadOfferLetter,
  checkIn,
  checkOut,
  listAttendance,
  requestLeave,
  listLeaves,
  updateLeaveStatus,
  listPayrollRuns,
  getPayrollRun,
  createPayrollRun,
  downloadPayslip,
} from '../controllers/hr.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const hrRouter = Router();

hrRouter.use(requireAuth);
hrRouter.get('/employees', listEmployees);
hrRouter.post('/employees', createEmployee);
hrRouter.post('/employees/:id/offer-letter', generateOfferLetter);
hrRouter.get('/employees/:id/offer-letter', downloadOfferLetter);
hrRouter.post('/employees/:id/check-in', checkIn);
hrRouter.post('/employees/:id/check-out', checkOut);
hrRouter.get('/attendance', listAttendance);
hrRouter.get('/leaves', listLeaves);
hrRouter.post('/leaves', requestLeave);
hrRouter.patch('/leaves/:id/status', updateLeaveStatus);
hrRouter.get('/payroll/runs', listPayrollRuns);
hrRouter.post('/payroll/runs', createPayrollRun);
hrRouter.get('/payroll/runs/:id', getPayrollRun);
hrRouter.get('/payroll/payslips/:id/download', downloadPayslip);
