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

export interface LeaveType {
  id: string;
  name: string;
  annual_quota_days: string | null;
  is_paid: boolean;
  counts_towards_balance: boolean;
}

export interface Holiday {
  id: string;
  name: string;
  holiday_date: string;
  region: string | null;
}

export interface Shift {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
}

export interface SalaryComponent {
  id: string;
  name: string;
  component_type: 'earning' | 'deduction';
  calculation: 'fixed' | 'percent_of_basic';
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

export function useLeaveTypes() {
  return useQuery<{ leaveTypes: LeaveType[] }>({
    queryKey: ['hr-leave-types'],
    queryFn: async () => (await api.get('/hr/leave-types')).data,
  });
}

export function useHolidays() {
  return useQuery<{ holidays: Holiday[] }>({
    queryKey: ['hr-holidays'],
    queryFn: async () => (await api.get('/hr/holidays')).data,
  });
}

export function useShifts() {
  return useQuery<{ shifts: Shift[] }>({
    queryKey: ['hr-shifts'],
    queryFn: async () => (await api.get('/hr/shifts')).data,
  });
}

export function useSalaryComponents() {
  return useQuery<{ salaryComponents: SalaryComponent[] }>({
    queryKey: ['hr-salary-components'],
    queryFn: async () => (await api.get('/hr/salary-components')).data,
  });
}
