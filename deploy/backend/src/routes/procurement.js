import { Router } from 'express';
import { changelogService } from '../services/changelogService.js';
import {
  procurementTypeRepository,
  procurementMethodRepository,
  changelogRepository
} from '../models/procurementModel.js';
import { requireAdmin } from '../middleware/auth.js';

const router = Router();

// ========== 采购类型 ==========
router.get('/types', async (req, res) => {
  try {
    const types = await procurementTypeRepository.getAll();
    res.json({ success: true, data: types });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/types', requireAdmin, async (req, res) => {
  try {
    const t = await procurementTypeRepository.create(req.body);
    res.json({ success: true, data: t });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/types/:id', requireAdmin, async (req, res) => {
  try {
    const t = await procurementTypeRepository.update(req.params.id, req.body);
    res.json({ success: true, data: t });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/types/:id', requireAdmin, async (req, res) => {
  try {
    await procurementTypeRepository.delete(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 采购方式 ==========
router.get('/methods', async (req, res) => {
  try {
    const methods = await procurementMethodRepository.getAll();
    res.json({ success: true, data: methods });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/methods', requireAdmin, async (req, res) => {
  try {
    const m = await procurementMethodRepository.create(req.body);
    res.json({ success: true, data: m });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/methods/:id', requireAdmin, async (req, res) => {
  try {
    const m = await procurementMethodRepository.update(req.params.id, req.body);
    res.json({ success: true, data: m });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/methods/:id', requireAdmin, async (req, res) => {
  try {
    await procurementMethodRepository.delete(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 变更记录 ==========
router.get('/changelog/pending', async (req, res) => {
  try {
    const changes = await changelogService.getPendingChanges();
    res.json({ success: true, data: changes });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/changelog', async (req, res) => {
  try {
    const { status, limit } = req.query;
    const changes = await changelogRepository.getAll({ status, limit: parseInt(limit) || 50 });
    res.json({ success: true, data: changes });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 审核变更
router.post('/changelog/:id/approve', async (req, res) => {
  try {
    const r = await changelogService.approveChange(req.params.id, req.body.notes || '');
    res.json(r);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/changelog/:id/reject', async (req, res) => {
  try {
    const r = await changelogService.rejectChange(req.params.id, req.body.notes || '');
    res.json(r);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取完整的 N×M 矩阵
router.get('/matrix', async (req, res) => {
  try {
    const types = await procurementTypeRepository.getAll();
    const methods = await procurementMethodRepository.getAll();
    res.json({
      success: true,
      data: { types, methods }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
