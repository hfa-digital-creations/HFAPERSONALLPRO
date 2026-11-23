import { Router } from 'express';
import {
  create,
  list,
  remove,
  seoAudit,
  audioUpload,
  studioMeta,
  listStudioProjects,
  createStudioProject,
  getStudioProject,
  prepareStudioScript,
  writeStudioScript,
  deleteStudioProject,
} from '../controllers/research.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const researchRouter = Router();

researchRouter.use(requireAuth);

// Research Studio (client brief -> competitors -> script)
researchRouter.get('/studio/meta', studioMeta);
researchRouter.get('/studio', listStudioProjects);
researchRouter.post('/studio', audioUpload.single('audio'), createStudioProject);
researchRouter.get('/studio/:id', getStudioProject);
researchRouter.post('/studio/:id/script-plan', prepareStudioScript);
researchRouter.post('/studio/:id/script', writeStudioScript);
researchRouter.delete('/studio/:id', deleteStudioProject);

researchRouter.get('/', list);
researchRouter.post('/', create);
researchRouter.post('/seo-audit', seoAudit);
researchRouter.delete('/:id', remove);
