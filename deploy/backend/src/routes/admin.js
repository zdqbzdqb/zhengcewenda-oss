import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { graphRepository, regulationRepository } from '../models/mysqlModel.js';

const router = Router();

// ========== 节点管理 ==========

// 创建节点
router.post('/nodes', async (req, res) => {
  try {
    const nodeData = {
      id: `node-${uuidv4().substring(0, 8)}`,
      name: req.body.name,
      type: req.body.type || 'step',
      description: req.body.description,
      required_docs: req.body.required_docs || [],
      owner_dept: req.body.owner_dept,
      duration_days: req.body.duration_days || 1,
      regulations: req.body.regulations || [],
      sort_order: req.body.sort_order || 0
    };
    
    const node = await graphRepository.createNode(nodeData);
    res.json({ success: true, data: node });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 更新节点
router.put('/nodes/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute(
      `UPDATE process_nodes SET 
        name = ?, type = ?, description = ?, required_docs = ?, 
        owner_dept = ?, duration_days = ?, regulations = ?, sort_order = ?
       WHERE id = ?`,
      [
        req.body.name,
        req.body.type,
        req.body.description,
        JSON.stringify(req.body.required_docs || []),
        req.body.owner_dept,
        req.body.duration_days,
        JSON.stringify(req.body.regulations || []),
        req.body.sort_order,
        id
      ]
    );
    
    res.json({ success: true, message: '节点更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除节点
router.delete('/nodes/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute('DELETE FROM process_nodes WHERE id = ?', [id]);
    res.json({ success: true, message: '节点删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 关系管理 ==========

// 创建关系
router.post('/relationships', async (req, res) => {
  try {
    const { from_node_id, to_node_id, relationship_type, condition_text } = req.body;
    const rel = await graphRepository.createRelationship(from_node_id, to_node_id, relationship_type || 'NEXT', condition_text);
    res.json({ success: true, data: rel });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除关系
router.delete('/relationships/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute('DELETE FROM node_relationships WHERE id = ?', [id]);
    res.json({ success: true, message: '关系删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 法规管理 ==========

// 创建法规
router.post('/regulations', async (req, res) => {
  try {
    const regData = {
      id: `reg-${uuidv4().substring(0, 8)}`,
      title: req.body.title,
      content: req.body.content,
      category: req.body.category || 'general',
      effective_date: req.body.effective_date || new Date()
    };
    
    const result = await regulationRepository.addRegulation(regData);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 更新法规
router.put('/regulations/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute(
      `UPDATE regulations SET title = ?, content = ?, category = ?, effective_date = ?, status = ? WHERE id = ?`,
      [
        req.body.title,
        req.body.content,
        req.body.category,
        req.body.effective_date,
        req.body.status,
        id
      ]
    );
    
    res.json({ success: true, message: '法规更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取单条法规详情
router.get('/regulations/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM regulations WHERE id = ?',
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: '法规不存在' });
    }
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 获取所有法规
router.get('/regulations', async (req, res) => {
  try {
    const regs = await regulationRepository.getAllRegulations();
    res.json({ success: true, data: regs });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 删除法规
router.delete('/regulations/:id', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { id } = req.params;
    
    await pool.execute('DELETE FROM regulations WHERE id = ?', [id]);
    res.json({ success: true, message: '法规删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 系统配置 ==========

// 获取配置
router.get('/config', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const [rows] = await pool.execute('SELECT * FROM system_config');
    
    const config = {};
    for (const row of rows) {
      config[row.key] = row.value;
    }
    
    res.json({ success: true, data: config });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 更新配置
router.put('/config', async (req, res) => {
  try {
    const pool = await (await import('../models/mysqlModel.js')).getPool();
    const { key, value } = req.body;
    
    await pool.execute(
      'UPDATE system_config SET value = ? WHERE `key` = ?',
      [value, key]
    );
    
    res.json({ success: true, message: '配置更新成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
