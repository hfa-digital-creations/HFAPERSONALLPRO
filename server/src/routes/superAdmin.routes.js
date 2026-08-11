import { Router } from 'express';
import {
  listAllUsers,
  updateUser,
  setUserFeature,
  getUserPermissions,
  setUserPermissionHandler,
  createUserInvite,
  getInvites,
  revokeUserInvite,
  addProjectMember,
  removeProjectMember,
  listProjectMembers,
} from '../controllers/superAdmin.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const superAdminRouter = Router();

// 'owner' is the legacy pre-super_admin role (see permissions.service.js's
// isSuperAdmin) — kept here too so a future/manually-created owner
// account isn't locked out of a router every other admin surface treats
// owner as a super_admin peer for.
superAdminRouter.use(requireAuth, requireRole('super_admin', 'owner', 'admin'));

// Every handler below enforces the actual admin-vs-super_admin boundary
// itself (org-scoping, target-role restrictions, the permission
// escalation guard) — the route-level gate above only establishes "you're
// at least an admin", not "you can touch this specific user/invite/project".
superAdminRouter.get('/users', listAllUsers);
superAdminRouter.patch('/users/:id', updateUser);
superAdminRouter.put('/users/:id/features', setUserFeature);
superAdminRouter.get('/users/:id/permissions', getUserPermissions);
superAdminRouter.put('/users/:id/permissions', setUserPermissionHandler);
superAdminRouter.get('/invites', getInvites);
superAdminRouter.post('/invites', createUserInvite);
superAdminRouter.post('/invites/:id/revoke', revokeUserInvite);
superAdminRouter.get('/projects/:id/members', listProjectMembers);
superAdminRouter.post('/projects/:id/members', addProjectMember);
superAdminRouter.delete('/projects/:id/members/:userId', removeProjectMember);
