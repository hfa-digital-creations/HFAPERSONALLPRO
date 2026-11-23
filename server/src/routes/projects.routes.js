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
