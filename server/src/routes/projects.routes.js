import { Router } from 'express';
import multer from 'multer';
import {
  listProjects,
  getProject,
  createProject,
  updateProject,
  deleteProject,
  listTasks,
  listUnassignedTasks,
  createTask,
  updateTask,
  getTaskDetail,
  deleteTask,
  retryAnalysisHandler,
  createChecklist,
  addChecklistItem,
  toggleChecklistItem,
  addTaskComment,
  uploadTaskAttachment,
  downloadTaskAttachment,
  addTaskDependency,
  removeTaskDependency,
  listAutomationRules,
  createAutomationRule,
  toggleAutomationRule,
  deleteAutomationRule,
  listAutomationRuns,
  getProjectTimeline,
} from '../controllers/projects.controller.js';
import {
  listProjectDocs,
  getProjectDoc,
  createProjectDoc,
  updateProjectDoc,
  deleteProjectDoc,
  listProjectDocVersions,
} from '../controllers/projectDocs.controller.js';
import { listChatMessages, sendChatMessage, deleteChatMessage } from '../controllers/projectChat.controller.js';
import { getWhiteboard, saveWhiteboard } from '../controllers/whiteboard.controller.js';
import {
  getRunningTimer,
  startTimer,
  stopTimer,
  addManualEntry,
  listTaskTimeEntries,
  deleteTimeEntry,
  getProjectTimesheet,
  exportTimesheetCsv,
  exportTimesheetPdf,
  getBillableSummary,
  convertBillableTimeToInvoice,
} from '../controllers/timeTracking.controller.js';
import {
  listEpics,
  createEpic,
  updateEpic,
  deleteEpic,
  listSprints,
  createSprint,
  updateSprintStatus,
  deleteSprint,
  getSprintBoard,
  getBacklog,
  getSprintBurndown,
} from '../controllers/sprints.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../services/permissions.service.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

export const projectsRouter = Router();

projectsRouter.use(requireAuth);
// Only the primary projects/tasks CRUD is gated by the granular
// resource.action permission catalog (see config/permissions.js) — the
// many project sub-resources below (docs, chat, whiteboard, timesheets,
// epics, sprints, checklists) stay governed by the coarser 'projects'
// feature toggle only, consistent with this phase's "core modules" scope.
// ---- AI Project Manager ----
// Health of every running project (from the daily check) + team workload.
projectsRouter.get('/ai/overview', requirePermission('projects', 'view'), async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { query } = await import('../config/db.js');
    const orgId = getEffectiveOrganizationId(req);
    const [projects, team] = await Promise.all([
      query(
        `SELECT id, name, status, start_date, due_date, health, health_note, progress_pct, health_checked_at FROM projects
         WHERE organization_id = $1 AND deleted_at IS NULL AND status IN ('planning', 'active')
         ORDER BY CASE health WHEN 'late' THEN 0 WHEN 'at_risk' THEN 1 WHEN 'on_track' THEN 2 ELSE 3 END, due_date NULLS LAST`,
        [orgId]
      ),
      query(
        `SELECT u.id, u.name, count(t.id) FILTER (WHERE t.status <> 'done')::int AS open_tasks,
                count(t.id) FILTER (WHERE t.status <> 'done' AND t.due_date < current_date)::int AS overdue
         FROM users u LEFT JOIN tasks t ON t.assignee_id = u.id AND t.deleted_at IS NULL
         WHERE u.is_active AND u.organization_id = $1 AND u.role IN ('admin', 'owner', 'employee') GROUP BY u.id ORDER BY open_tasks DESC`,
        [orgId]
      ),
    ]);
    res.json({ projects: projects.rows, team: team.rows });
  } catch (err) {
    next(err);
  }
});
// Plan a whole project from a brief (runs as an AI Company task), or run the daily check now.
projectsRouter.post('/ai/plan', requirePermission('projects', 'create'), async (req, res, next) => {
  try {
    const { z } = await import('zod');
    const b = z
      .object({
        brief: z.string().trim().min(10).max(3000),
        name: z.string().trim().max(200).optional(),
        clientId: z.string().uuid().optional().nullable(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        budget: z.number().nonnegative().optional(),
      })
      .parse(req.body);
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { runNow } = await import('../services/aiCompany/company.service.js');
    res.status(201).json({ task: await runNow(getEffectiveOrganizationId(req), { agent: 'project_manager', type: 'plan_project', input: b, dryRun: false }) });
  } catch (err) {
    next(err);
  }
});
projectsRouter.post('/ai/check', requirePermission('projects', 'view'), async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { runNow } = await import('../services/aiCompany/company.service.js');
    res.status(201).json({ task: await runNow(getEffectiveOrganizationId(req), { agent: 'project_manager', type: 'projects_daily' }) });
  } catch (err) {
    next(err);
  }
});
projectsRouter.get('/ai/tasks/:id', requirePermission('projects', 'view'), async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { getTask } = await import('../services/aiCompany/company.service.js');
    const t = await getTask(getEffectiveOrganizationId(req), req.params.id);
    if (!t) return res.status(404).json({ error: 'Not found' });
    res.json({ task: { id: t.id, status: t.status, summary: t.summary, error: t.error, output: t.output } });
  } catch (err) {
    next(err);
  }
});

projectsRouter.get('/', requirePermission('projects', 'view'), listProjects);
projectsRouter.post('/', requirePermission('projects', 'create'), createProject);
projectsRouter.get('/:id', requirePermission('projects', 'view'), getProject);
projectsRouter.patch('/:id', requirePermission('projects', 'edit'), updateProject);
projectsRouter.delete('/:id', requirePermission('projects', 'delete'), deleteProject);
projectsRouter.post('/:id/retry-analysis', requirePermission('projects', 'edit'), retryAnalysisHandler);

// Registered before /tasks/:id below — Express matches in order, and
// "unassigned" would otherwise be swallowed as an :id.
projectsRouter.get('/tasks/unassigned', requirePermission('tasks', 'view'), listUnassignedTasks);
projectsRouter.get('/:projectId/tasks', requirePermission('tasks', 'view'), listTasks);
projectsRouter.post('/:projectId/tasks', requirePermission('tasks', 'create'), createTask);
projectsRouter.patch('/tasks/:id', requirePermission('tasks', 'edit'), updateTask);
projectsRouter.get('/tasks/:id', requirePermission('tasks', 'view'), getTaskDetail);
projectsRouter.delete('/tasks/:id', requirePermission('tasks', 'delete'), deleteTask);
projectsRouter.post('/tasks/:id/checklists', createChecklist);
projectsRouter.post('/tasks/checklists/:checklistId/items', addChecklistItem);
projectsRouter.patch('/tasks/checklist-items/:itemId', toggleChecklistItem);
projectsRouter.post('/tasks/:id/comments', addTaskComment);
projectsRouter.post('/tasks/:id/attachments', upload.single('file'), uploadTaskAttachment);
projectsRouter.get('/tasks/attachments/:attachmentId/download', downloadTaskAttachment);
projectsRouter.post('/tasks/:id/dependencies', addTaskDependency);
projectsRouter.delete('/tasks/dependencies/:dependencyId', removeTaskDependency);

projectsRouter.get('/:projectId/automation-rules', listAutomationRules);
projectsRouter.post('/:projectId/automation-rules', createAutomationRule);
projectsRouter.patch('/automation-rules/:ruleId', toggleAutomationRule);
projectsRouter.delete('/automation-rules/:ruleId', deleteAutomationRule);
projectsRouter.get('/:projectId/automation-runs', listAutomationRuns);
projectsRouter.get('/:projectId/timeline', getProjectTimeline);

projectsRouter.get('/:projectId/chat', listChatMessages);
projectsRouter.post('/:projectId/chat', sendChatMessage);
projectsRouter.delete('/chat/:messageId', deleteChatMessage);

projectsRouter.get('/:projectId/whiteboard', getWhiteboard);
projectsRouter.put('/:projectId/whiteboard', saveWhiteboard);

projectsRouter.get('/:projectId/docs', listProjectDocs);
projectsRouter.post('/:projectId/docs', createProjectDoc);
projectsRouter.get('/docs/:id', getProjectDoc);
projectsRouter.patch('/docs/:id', updateProjectDoc);
projectsRouter.delete('/docs/:id', deleteProjectDoc);
projectsRouter.get('/docs/:id/versions', listProjectDocVersions);

projectsRouter.get('/time/running', getRunningTimer);
projectsRouter.post('/tasks/:id/time/start', startTimer);
projectsRouter.post('/tasks/:id/time/stop', stopTimer);
projectsRouter.post('/tasks/:id/time/manual', addManualEntry);
projectsRouter.get('/tasks/:id/time', listTaskTimeEntries);
projectsRouter.delete('/time/:entryId', deleteTimeEntry);
projectsRouter.get('/:projectId/timesheet', getProjectTimesheet);
projectsRouter.get('/:projectId/timesheet/export.csv', exportTimesheetCsv);
projectsRouter.get('/:projectId/timesheet/export.pdf', exportTimesheetPdf);
projectsRouter.get('/:projectId/timesheet/billable', getBillableSummary);
projectsRouter.post('/:projectId/timesheet/convert-to-invoice', convertBillableTimeToInvoice);

projectsRouter.get('/:projectId/epics', listEpics);
projectsRouter.post('/:projectId/epics', createEpic);
projectsRouter.patch('/epics/:epicId', updateEpic);
projectsRouter.delete('/epics/:epicId', deleteEpic);

projectsRouter.get('/:projectId/sprints', listSprints);
projectsRouter.post('/:projectId/sprints', createSprint);
projectsRouter.patch('/sprints/:sprintId', updateSprintStatus);
projectsRouter.delete('/sprints/:sprintId', deleteSprint);
projectsRouter.get('/sprints/:sprintId/board', getSprintBoard);
projectsRouter.get('/sprints/:sprintId/burndown', getSprintBurndown);
projectsRouter.get('/:projectId/backlog', getBacklog);
