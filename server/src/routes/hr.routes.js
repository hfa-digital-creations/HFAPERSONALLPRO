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
