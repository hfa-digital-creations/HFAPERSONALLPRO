import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { clientsRouter } from './clients.routes.js';
import { projectsRouter } from './projects.routes.js';
import { dashboardRouter } from './dashboard.routes.js';
import { aiRouter } from './ai.routes.js';
import { proposalsRouter } from './proposals.routes.js';
import { invoicesRouter } from './invoices.routes.js';
import { knowledgeRouter } from './knowledge.routes.js';
import { marketingRouter } from './marketing.routes.js';
import { researchRouter } from './research.routes.js';
import { financeRouter } from './finance.routes.js';
import { hrRouter } from './hr.routes.js';
import { systemRouter } from './system.routes.js';
import { voiceRouter } from './voice.routes.js';
import { dealsRouter } from './deals.routes.js';
import { supportRouter } from './support.routes.js';

export const apiRouter = Router();

apiRouter.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

apiRouter.use('/auth', authRouter);
apiRouter.use('/clients', clientsRouter);
apiRouter.use('/deals', dealsRouter);
apiRouter.use('/projects', projectsRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/ai', aiRouter);
apiRouter.use('/proposals', proposalsRouter);
apiRouter.use('/invoices', invoicesRouter);
apiRouter.use('/knowledge', knowledgeRouter);
apiRouter.use('/marketing', marketingRouter);
apiRouter.use('/research', researchRouter);
apiRouter.use('/finance', financeRouter);
apiRouter.use('/hr', hrRouter);
apiRouter.use('/system', systemRouter);
apiRouter.use('/voice', voiceRouter);
apiRouter.use('/support', supportRouter);
