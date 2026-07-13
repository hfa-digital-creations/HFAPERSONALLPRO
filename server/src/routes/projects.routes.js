import { Router } from 'express';
import {
  listProjects,
  createProject,
  updateProject,
  deleteProject,
  listTasks,
  createTask,
  updateTask,
} from '../controllers/projects.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const projectsRouter = Router();

projectsRouter.use(requireAuth);
projectsRouter.get('/', listProjects);
projectsRouter.post('/', createProject);
projectsRouter.patch('/:id', updateProject);
projectsRouter.delete('/:id', deleteProject);

projectsRouter.get('/:projectId/tasks', listTasks);
projectsRouter.post('/:projectId/tasks', createTask);
projectsRouter.patch('/tasks/:id', updateTask);
