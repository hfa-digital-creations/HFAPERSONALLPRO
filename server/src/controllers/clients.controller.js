import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const clientSchema = z.object({
  name: z.string().min(1).max(150),
  company: z.string().max(150).optional(),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().max(30).optional(),
  status: z.enum(['lead', 'active', 'paused', 'churned']).optional(),
  notes: z.string().optional(),
});

export const listClients = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT c.*, u.name AS owner_name
     FROM clients c
     LEFT JOIN users u ON u.id = c.owner_id
     ORDER BY c.created_at DESC`
  );
  res.json({ clients: rows });
});

export const getClient = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM clients WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Client not found');
  res.json({ client: rows[0] });
});

export const createClient = asyncHandler(async (req, res) => {
  const body = clientSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO clients (name, company, email, phone, status, notes, owner_id)
     VALUES ($1, $2, $3, $4, COALESCE($5, 'lead'), $6, $7)
     RETURNING *`,
    [body.name, body.company || null, body.email || null, body.phone || null, body.status || null, body.notes || null, req.user.id]
  );
  res.status(201).json({ client: rows[0] });
});

export const updateClient = asyncHandler(async (req, res) => {
  const body = clientSchema.partial().parse(req.body);
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const setClause = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  const { rows } = await query(
    `UPDATE clients SET ${setClause}, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  if (!rows[0]) throw new ApiError(404, 'Client not found');
  res.json({ client: rows[0] });
});

export const deleteClient = asyncHandler(async (req, res) => {
  const { rowCount } = await query('DELETE FROM clients WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ApiError(404, 'Client not found');
  res.status(204).send();
});
