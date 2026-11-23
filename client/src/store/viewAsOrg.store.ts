import { create } from 'zustand';

// A super admin "viewing as" a specific organization — set from the
// Super Admin hierarchy view's "View Organization" action, cleared by
// the exit control in the sidebar banner (AppShell). Only ever
// meaningful for a super admin; api.ts's request interceptor attaches
// this as the X-View-As-Organization header on every request, and the
// backend (permissions.service.js#getEffectiveOrganizationId) only
// consults that header for a super_admin actor — a real admin/employee
// is always scoped to their own organization regardless.
interface ViewAsOrgState {
  organizationId: string | null;
  organizationName: string | null;
  setViewAsOrg: (organizationId: string, organizationName: string) => void;
  clearViewAsOrg: () => void;
}

export const useViewAsOrgStore = create<ViewAsOrgState>((set) => ({
  organizationId: null,
  organizationName: null,
  setViewAsOrg: (organizationId, organizationName) => set({ organizationId, organizationName }),
  clearViewAsOrg: () => set({ organizationId: null, organizationName: null }),
}));
