// Canonical resource.action catalog for the granular RBAC layer — kept
// deliberately smaller than the full module list (see features.js):
// this only covers the "core modules" phase of organization-scoped RBAC
// (organizations + users + the primary business tables). Every other
// module (marketing/hr/knowledge/automation/etc.) is still gated by the
// coarser per-user feature toggle in featureAccess.service.js, untouched
// by this layer.
export const RESOURCES = ['organizations', 'users', 'clients', 'projects', 'tasks', 'invoices', 'proposals', 'deals'];
export const ACTIONS = ['view', 'create', 'edit', 'delete'];

export function isValidResource(resource) {
  return RESOURCES.includes(resource);
}
export function isValidAction(action) {
  return ACTIONS.includes(action);
}

export function permissionKey(resource, action) {
  return `${resource}.${action}`;
}
