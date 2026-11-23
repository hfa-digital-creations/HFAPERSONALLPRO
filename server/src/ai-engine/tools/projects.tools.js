import { query } from '../../config/db.js';
import { ApiError } from '../../utils/apiError.js';
import { orgClause } from '../toolContext.js';
import { deleteTaskRecord } from '../../controllers/projects.controller.js';
import {
  createProjectAction,
  createTaskInProjectAction,
  listOverdueTasks,
  summarizeProjectProgress,
} from '../actionLogic.js';

async function resolveTask(title, projectName) {
  const params = [`%${title}%`, `%${projectName}%`];
  const scope = orgClause('p.organization_id', params);
  const { rows } = await query(
    `SELECT t.id, t.title, p.name AS project_name,
       (SELECT COUNT(*)::int FROM tasks st WHERE st.parent_task_id = t.id) AS subtask_count,
       (SELECT COUNT(*)::int FROM task_attachments a WHERE a.task_id = t.id) AS attachment_count
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     WHERE t.title ILIKE $1 AND p.name ILIKE $2 AND t.deleted_at IS NULL${scope}
     ORDER BY t.created_at DESC LIMIT 1`,
    params
  );
  const task = rows[0];
  if (!task) {
    throw new ApiError(404, `I couldn't find a task matching "${title}" in a project matching "${projectName}".`);
  }
  return task;
}

/** @type {import('./types.js').ToolDefinition[]} */
export const projectsTools = [
  {
    name: 'create_project',
    module: 'projects',
    description: 'Create a new project for a client. Creates the client record too if it does not already exist.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        projectType: { type: 'string', description: 'Short label for the kind of project, e.g. "website redesign"' },
        clientName: { type: 'string', description: 'Name of the client this project is for' },
      },
      required: ['projectType', 'clientName'],
    },
    handler: async (args, ctx) => createProjectAction(args.projectType, args.clientName, ctx.userId),
  },
  {
    name: 'create_task',
    module: 'projects',
    description: 'Create a new task inside an existing project, matched by name.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Task title' },
        projectName: { type: 'string', description: 'Name (or partial name) of the project to add the task to' },
      },
      required: ['title', 'projectName'],
    },
    handler: async (args, ctx) => createTaskInProjectAction(args.title, args.projectName, ctx.userId),
  },
  {
    name: 'list_overdue_tasks',
    module: 'projects',
    description: 'List tasks that are past their due date and not yet done, across all projects.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => listOverdueTasks(),
  },
  {
    name: 'summarize_project_progress',
    module: 'projects',
    description: 'Summarize task-completion progress for active projects, optionally filtered to one project by name.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        projectName: { type: 'string', description: 'Optional project name to filter to a single project' },
      },
    },
    handler: async (args) => summarizeProjectProgress(args.projectName),
  },
  {
    name: 'delete_task',
    module: 'projects',
    description:
      'Permanently delete a task by title within a project. This also removes its subtasks, checklists, comments, and attachments. Requires user confirmation before it runs.',
    destructive: true,
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Title (or partial title) of the task to delete' },
        projectName: { type: 'string', description: 'Name (or partial name) of the project the task belongs to' },
      },
      required: ['title', 'projectName'],
    },
    summarize: async (args) => {
      const task = await resolveTask(args.title, args.projectName);
      const extra = task.subtask_count || task.attachment_count
        ? ` (including ${task.subtask_count} subtask${task.subtask_count === 1 ? '' : 's'} and ${task.attachment_count} attachment${task.attachment_count === 1 ? '' : 's'})`
        : '';
      return `Delete task "${task.title}" from ${task.project_name}${extra}? This cannot be undone.`;
    },
    handler: async (args) => {
      const task = await resolveTask(args.title, args.projectName);
      await deleteTaskRecord(task.id);
      return { content: `Deleted task "${task.title}" from ${task.project_name}.` };
    },
  },
];
