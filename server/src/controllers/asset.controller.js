import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const CATEGORY_PREFIX = {
  laptop: 'LAP',
  desktop: 'DSK',
  mobile: 'MOB',
  sim: 'SIM',
  monitor: 'MON',
  keyboard: 'KBD',
  mouse: 'MOU',
  access_card: 'ACC',
  id_card: 'IDC',
  software_license: 'LIC',
  vehicle: 'VEH',
  other: 'AST',
};

const ASSET_SELECT = `
  SELECT a.*, alloc.id AS current_allocation_id, alloc.employee_id AS current_employee_id, e.name AS current_employee_name
  FROM company_assets a
  LEFT JOIN asset_allocations alloc ON alloc.asset_id = a.id AND alloc.returned_date IS NULL
  LEFT JOIN employees e ON e.id = alloc.employee_id
`;

export const listAssets = asyncHandler(async (req, res) => {
  const { rows } = await query(`${ASSET_SELECT} ORDER BY a.created_at DESC`);
  res.json({ assets: rows });
});

const createAssetSchema = z.object({
  category: z.enum(Object.keys(CATEGORY_PREFIX)),
  name: z.string().min(1).max(150),
  serialNumber: z.string().max(100).optional(),
  purchaseDate: z.string().optional(),
  notes: z.string().optional(),
});

export const createAsset = asyncHandler(async (req, res) => {
  const body = createAssetSchema.parse(req.body);

  const asset = await withTransaction(async (client) => {
    const { rows: seqRows } = await client.query(`SELECT nextval('asset_tag_seq') AS n`);
    const tag = `${CATEGORY_PREFIX[body.category]}-${String(seqRows[0].n).padStart(4, '0')}`;
    const { rows } = await client.query(
      `INSERT INTO company_assets (asset_tag, category, name, serial_number, purchase_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [tag, body.category, body.name, body.serialNumber || null, body.purchaseDate || null, body.notes || null]
    );
    return rows[0];
  });

  res.status(201).json({ asset });
});

export const assignAsset = asyncHandler(async (req, res) => {
  const { employeeId } = z.object({ employeeId: z.string().uuid() }).parse(req.body);

  const { rows: assetRows } = await query('SELECT * FROM company_assets WHERE id = $1', [req.params.id]);
  const asset = assetRows[0];
  if (!asset) throw new ApiError(404, 'Asset not found');
  if (asset.status !== 'available') throw new ApiError(409, `This asset is currently ${asset.status}, not available to assign.`);

  const allocation = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO asset_allocations (asset_id, employee_id, created_by) VALUES ($1, $2, $3) RETURNING *`,
      [req.params.id, employeeId, req.user.id]
    );
    await client.query(`UPDATE company_assets SET status = 'assigned' WHERE id = $1`, [req.params.id]);
    return rows[0];
  });

  res.status(201).json({ allocation });
});

export const returnAsset = asyncHandler(async (req, res) => {
  const { returnCondition, needsMaintenance } = z
    .object({ returnCondition: z.string().optional(), needsMaintenance: z.boolean().optional() })
    .parse(req.body);

  const { rows: allocRows } = await query('SELECT * FROM asset_allocations WHERE id = $1', [req.params.allocationId]);
  const allocation = allocRows[0];
  if (!allocation) throw new ApiError(404, 'Allocation not found');
  if (allocation.returned_date) throw new ApiError(409, 'This allocation was already returned.');

  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE asset_allocations SET returned_date = CURRENT_DATE, return_condition = $2 WHERE id = $1 RETURNING *`,
      [req.params.allocationId, returnCondition || null]
    );
    await client.query(`UPDATE company_assets SET status = $2 WHERE id = $1`, [
      allocation.asset_id,
      needsMaintenance ? 'maintenance' : 'available',
    ]);
    return rows[0];
  });

  res.json({ allocation: updated });
});

export const listEmployeeAssets = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.asset_tag, a.category, a.name, alloc.id AS allocation_id, alloc.assigned_date
     FROM asset_allocations alloc
     JOIN company_assets a ON a.id = alloc.asset_id
     WHERE alloc.employee_id = $1 AND alloc.returned_date IS NULL
     ORDER BY alloc.assigned_date DESC`,
    [req.params.id]
  );
  res.json({ assets: rows });
});

export const listAssetHistory = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT alloc.*, e.name AS employee_name
     FROM asset_allocations alloc
     JOIN employees e ON e.id = alloc.employee_id
     WHERE alloc.asset_id = $1
     ORDER BY alloc.assigned_date DESC`,
    [req.params.id]
  );
  res.json({ history: rows });
});
