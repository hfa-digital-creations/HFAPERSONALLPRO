export interface Task {
  id: string;
  title: string;
  status: 'todo' | 'in_progress' | 'review' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assignee_id: string | null;
  assignee_name: string | null;
  due_date: string | null;
  subtask_count: number;
  subtask_done_count: number;
  generated_by_ai?: boolean;
}
