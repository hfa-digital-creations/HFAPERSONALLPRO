import { create } from 'zustand';

export type PermissionResource = 'organizations' | 'users' | 'clients' | 'projects' | 'tasks' | 'invoices' | 'proposals' | 'deals';
export type PermissionAction = 'view' | 'create' | 'edit' | 'delete';
export type PermissionGrid = Record<PermissionResource, Record<PermissionAction, boolean>>;

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'super_admin' | 'owner' | 'admin' | 'employee';
  organization_id: string | null;
  avatar_url: string | null;
  wake_word: string;
  email_notifications_enabled: boolean;
  disabledFeatures?: string[];
  permissions?: PermissionGrid;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  setSession: (user: AuthUser, accessToken: string) => void;
  setAccessToken: (accessToken: string) => void;
  setUser: (user: AuthUser) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  setSession: (user, accessToken) => set({ user, accessToken }),
  setAccessToken: (accessToken) => set({ accessToken }),
  setUser: (user) => set({ user }),
  clearSession: () => set({ user: null, accessToken: null }),
}));
