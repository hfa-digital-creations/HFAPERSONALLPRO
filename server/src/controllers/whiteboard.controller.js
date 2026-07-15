import { z } from 'zod';
import { query } from '../config/db.js';
import { getIo } from '../sockets/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getWhiteboard = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM project_whiteboards WHERE project_id = $1', [req.params.projectId]);
  if (rows[0]) return res.json({ whiteboard: rows[0] });

  const { rows: created } = await query(
    `INSERT INTO project_whiteboards (project_id, elements) VALUES ($1, '[]'::jsonb)
     ON CONFLICT (project_id) DO UPDATE SET project_id = EXCLUDED.project_id
     RETURNING *`,
    [req.params.projectId]
  );
  res.json({ whiteboard: created[0] });
});

const elementSchema = z.object({
  id: z.string(),
  type: z.enum(['sticky', 'rect', 'ellipse', 'line', 'pen']),
  x: z.number(),
  y: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  x2: z.number().optional(),
  y2: z.number().optional(),
  points: z.array(z.number()).optional(),
  color: z.string(),
  text: z.string().optional(),
});

const saveSchema = z.object({ elements: z.array(elementSchema) });

export const saveWhiteboard = asyncHandler(async (req, res) => {
  const { elements } = saveSchema.parse(req.body);

  const { rows } = await query(
    `INSERT INTO project_whiteboards (project_id, elements, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (project_id) DO UPDATE SET elements = $2, updated_at = now()
     RETURNING *`,
    [req.params.projectId, JSON.stringify(elements)]
  );
  const whiteboard = rows[0];

  // Broadcast to every other tab/user currently viewing this project's
  // whiteboard so it stays in sync without a manual refresh. The saving
  // client already has this exact state locally, so excluding its own
  // socket avoids a pointless round-trip re-render of what it just sent.
  const socketId = req.headers['x-socket-id'];
  const emitter = socketId ? getIo()?.to(`project:${req.params.projectId}`).except(socketId) : getIo()?.to(`project:${req.params.projectId}`);
  emitter?.emit('project:whiteboard:update', { elements: whiteboard.elements, updatedAt: whiteboard.updated_at });

  res.json({ whiteboard });
});
