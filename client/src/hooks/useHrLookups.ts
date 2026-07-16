import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Department {
  id: string;
  name: string;
}

export interface Branch {
  id: string;
  name: string;
}

export interface Designation {
  id: string;
  title: string;
  department_id: string | null;
}

export interface EmploymentType {
  id: string;
  name: string;
}

// Small, low-churn admin setup lists shared between the employee
// create/edit form and the profile drawer — fetched once per lookup via
// TanStack Query's cache rather than duplicated per component.
export function useDepartments() {
  return useQuery<{ departments: Department[] }>({
    queryKey: ['hr-departments'],
    queryFn: async () => (await api.get('/hr/departments')).data,
  });
}

export function useBranches() {
  return useQuery<{ branches: Branch[] }>({
    queryKey: ['hr-branches'],
    queryFn: async () => (await api.get('/hr/branches')).data,
  });
}

export function useDesignations() {
  return useQuery<{ designations: Designation[] }>({
    queryKey: ['hr-designations'],
    queryFn: async () => (await api.get('/hr/designations')).data,
  });
}

export function useEmploymentTypes() {
  return useQuery<{ employmentTypes: EmploymentType[] }>({
    queryKey: ['hr-employment-types'],
    queryFn: async () => (await api.get('/hr/employment-types')).data,
  });
}
