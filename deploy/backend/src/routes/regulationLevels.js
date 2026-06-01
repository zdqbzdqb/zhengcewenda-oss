import { Router } from 'express';
import { getPool } from '../models/mysqlModel.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

// Get all regulation levels
router.get('/', asyncHandler(async (req, res) => {
  const pool = await getPool();
  const [levels] = await pool.execute(
    'SELECT * FROM internal_regulation_levels ORDER BY sort_order, level_number'
  );
  res.json({ success: true, data: levels });
}));

// Create a regulation level
router.post('/', asyncHandler(async (req, res) => {
  const { level_number, level_name, description, sort_order } = req.body;
  if (!level_number || !level_name) {
    return res.status(400).json({ success: false, error: 'level_number and level_name are required' });
  }
  const pool = await getPool();
  const id = `level-${Date.now()}`;
  await pool.execute(
    'INSERT INTO internal_regulation_levels (id, level_number, level_name, description, sort_order) VALUES (?, ?, ?, ?, ?)',
    [id, level_number, level_name, description || null, sort_order || level_number]
  );
  const [rows] = await pool.execute('SELECT * FROM internal_regulation_levels WHERE id = ?', [id]);
  res.status(201).json({ success: true, data: rows[0] });
}));

// Update a regulation level
router.put('/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { level_name, description, sort_order } = req.body;
  const pool = await getPool();
  const [result] = await pool.execute(
    'UPDATE internal_regulation_levels SET level_name = COALESCE(?, level_name), description = COALESCE(?, description), sort_order = COALESCE(?, sort_order) WHERE id = ?',
    [level_name, description, sort_order, id]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ success: false, error: 'Level not found' });
  }
  const [rows] = await pool.execute('SELECT * FROM internal_regulation_levels WHERE id = ?', [id]);
  res.json({ success: true, data: rows[0] });
}));

// Delete a regulation level
router.delete('/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const pool = await getPool();
  const [result] = await pool.execute('DELETE FROM internal_regulation_levels WHERE id = ?', [id]);
  if (result.affectedRows === 0) {
    return res.status(404).json({ success: false, error: 'Level not found' });
  }
  res.json({ success: true, message: 'Level deleted' });
}));

export default router;
