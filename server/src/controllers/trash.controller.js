import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { isValidEntityType, restoreFromTrash, permanentlyDelete, listTrash } from '../services/trash.service.js';

export const getTrash = asyncHandler(async (req, res) => {
  const items = await listTrash();
  res.json({ items });
});

export const restoreItem = asyncHandler(async (req, res) => {
  const { entityType, id } = req.params;
  if (!isValidEntityType(entityType)) throw new ApiError(400, `Unknown trash entity type "${entityType}".`);
  const row = await restoreFromTrash(entityType, id);
  if (!row) throw new ApiError(404, 'Not found in trash.');
  res.json({ restored: true });
});

export const permanentlyDeleteItem = asyncHandler(async (req, res) => {
  const { entityType, id } = req.params;
  if (!isValidEntityType(entityType)) throw new ApiError(400, `Unknown trash entity type "${entityType}".`);
  const deleted = await permanentlyDelete(entityType, id);
  if (!deleted) throw new ApiError(404, 'Not found in trash.');
  res.status(204).send();
});
