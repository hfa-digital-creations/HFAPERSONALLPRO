import { useAuthStore, type AuthUser, type PermissionResource, type PermissionAction } from '@/store/auth.store';

// 'owner' is the legacy pre-super_admin role — treated as super_admin's
// peer everywhere on the backend (permissions.service.js#isSuperAdmin);
// mirrored here so the frontend's own gating never disagrees with the API.
export function isSuperAdmin(user: AuthUser | null | undefined): boolean {
  return user?.role === 'super_admin' || user?.role === 'owner';
}

export function isAdmin(user: AuthUser | null | undefined): boolean {
  return user?.role === 'admin';
}

export function isEmployee(user: AuthUser | null | undefined): boolean {
  return user?.role === 'employee';
}

export function hasRole(user: AuthUser | null | undefined, ...roles: AuthUser['role'][]): boolean {
  return !!user && roles.includes(user.role);
}

// Frontend permission checks are NOT security — they only control what
// renders. The backend (requirePermission middleware, permissions
// .service.js) independently re-validates every protected operation
// regardless of what this returns.
export function hasPermission(user: AuthUser | null | undefined, resource: PermissionResource, action: PermissionAction): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  return user.permissions?.[resource]?.[action] === true;
}

// Convenience form for call sites that already have the user from the
// store — `can('projects', 'delete')` reads closer to the spec's own
// `if can("employees.create")` example than threading `user` everywhere.
export function can(resource: PermissionResource, action: PermissionAction): boolean {
  return hasPermission(useAuthStore.getState().user, resource, action);
}
