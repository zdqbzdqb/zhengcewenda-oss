/**
 * 汇编管理服务
 */
import { getPool } from '../models/mysqlModel.js';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs';

// 从纯文本内容中解析标题结构（用于文件集自动分解）
// 匹配：第X条、第X部分、第X章、（一）（二）（三）、数字编号
function parseHeadingsFromText(text) {
  if (!text) return [];
  const headings = [];
  const lines = text.split('\n');

  // 按行扫描，找出候选标题行
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.length < 2 || line.length > 200) continue;

    let matched = false;
    let title = '';
    let level = 0;

    // 第X条
    const articleMatch = line.match(/^第[一二三四五六七八九十百零〇0-9]+条\s+(.+)/);
    if (articleMatch) { title = articleMatch[1] || line; level = 1; matched = true; }

    // 第X部分/第X篇
    if (!matched) {
      const partMatch = line.match(/^第[一二三四五六七八九十百零〇0-9]+[部分篇章节]\s*(.+)?/);
      if (partMatch) { title = partMatch[1] || line; level = 1; matched = true; }
    }

    // （一）（二）（三）等括号标题
    if (!matched) {
      const bracketMatch = line.match(/^[\(（]([一二三四五六七八九十]+)[\)）]\s*(.+)/);
      if (bracketMatch) { title = bracketMatch[2] || line; level = 2; matched = true; }
    }

    // 一、二、三 等数字标题
    if (!matched) {
      const numMatch = line.match(/^[一二三四五六七八九十]+、\s*(.+)/);
      if (numMatch) { title = numMatch[1] || line; level = 2; matched = true; }
    }

    // 1. 2. 3. 数字编号
    if (!matched) {
      const dotMatch = line.match(/^(\d+)[\.、．]\s+(.+)/);
      if (dotMatch) { title = dotMatch[2] || line; level = 3; matched = true; }
    }

    if (matched) {
      headings.push({
        title: title.substring(0, 200),
        level,
        position: text.indexOf(line)  // 第一次出现位置
      });
    }
  }

  return headings;
}

// 文件内容提取（纯 Node.js，不依赖 Python）
import mammoth from 'mammoth';

export async function extractText(filePath, originalName) {
  const ext = path.extname(originalName).toLowerCase();

  // TXT/MD 直接读取
  if (ext === '.txt' || ext === '.md') {
    try {
      return fs.readFileSync(filePath, 'utf-8');
    } catch (e) {
      return `[读取失败] ${e.message}`;
    }
  }

  // DOCX/DOC 用 mammoth（不依赖 Python）
  if (ext === '.docx' || ext === '.doc') {
    try {
      if (ext === '.docx') {
        const result = await mammoth.extractRawText({ path: filePath });
        return result.value || `[${originalName}]\n提取结果为空`;
      } else {
        // .doc 用 mammoth 也支持（需 buffer）
        const result = await mammoth.extractRawText({ path: filePath });
        return result.value || `[${originalName}]\n提取结果为空`;
      }
    } catch (e) {
      return `[${originalName}]\nmammoth提取失败: ${e.message}`;
    }
  }

  // PDF 暂时用文本占位（完整PDF解析需额外库）
  if (ext === '.pdf') {
    return `[${originalName}]\n[PDF文件，内容提取功能开发中]\n文件名: ${originalName}`;
  }

  return `[${originalName}]\n不支持的格式: ${ext}`;
}

// ========== 汇编 CRUD ==========

export const compilationRepository = {
  // 创建汇编
  async create(data) {
    const pool = await getPool();
    const id = uuidv4();
    await pool.execute(
      'INSERT INTO compilations (id, name, description, status) VALUES (?, ?, ?, ?)',
      [id, data.name, data.description || '', data.status || 'draft']
    );
    return { id, name: data.name, description: data.description, status: data.status || 'draft' };
  },

  // 获取所有汇编
  async getAll() {
    const pool = await getPool();
    const [rows] = await pool.execute('SELECT * FROM compilations ORDER BY created_at DESC');
    return rows;
  },

  // 获取单个汇编
  async getById(id) {
    const pool = await getPool();
    const [rows] = await pool.execute('SELECT * FROM compilations WHERE id = ?', [id]);
    return rows[0] || null;
  },

  // 更新汇编
  async update(id, data) {
    const pool = await getPool();
    await pool.execute(
      'UPDATE compilations SET name = ?, description = ?, status = ? WHERE id = ?',
      [data.name, data.description || '', data.status || 'draft', id]
    );
    return this.getById(id);
  },

  // 删除汇编（含级联删除节点）
  async delete(id) {
    const pool = await getPool();
    // 先删除文件
    const nodes = await this.getNodes(id);
    for (const node of nodes) {
      if (node.file_path && fs.existsSync(node.file_path)) {
        try { fs.unlinkSync(node.file_path); } catch (_) {}
      }
    }
    await pool.execute('DELETE FROM compilation_nodes WHERE compilation_id = ?', [id]);
    await pool.execute('DELETE FROM compilations WHERE id = ?', [id]);
    return true;
  },

  // ========== 节点 CRUD ==========

  // 获取某汇编所有节点
  async getNodes(compilationId) {
    const pool = await getPool();
    const [rows] = await pool.execute(
      'SELECT * FROM compilation_nodes WHERE compilation_id = ? ORDER BY sort_order, created_at',
      [compilationId]
    );
    return rows;
  },

  // 获取完整树结构
  async getTree(compilationId) {
    const nodes = await this.getNodes(compilationId);
    const map = new Map();
    const roots = [];

    nodes.forEach(n => map.set(n.id, { ...n, children: [] }));

    nodes.forEach(n => {
      const node = map.get(n.id);
      if (n.parent_id && map.has(n.parent_id)) {
        map.get(n.parent_id).children.push(node);
      } else {
        roots.push(node);
      }
    });

    return roots;
  },

  // 创建节点
  async createNode(data) {
    const pool = await getPool();
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO compilation_nodes
       (id, compilation_id, parent_id, title, node_type, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, data.compilation_id, data.parent_id || null, data.title, data.node_type || 'folder', data.sort_order || 0]
    );
    return { id, ...data };
  },

  // 更新节点
  async updateNode(nodeId, data) {
    const pool = await getPool();
    const fields = [];
    const values = [];
    ['title', 'node_type', 'sort_order', 'parent_id'].forEach(k => {
      if (data[k] !== undefined) {
        fields.push(`${k} = ?`);
        values.push(data[k]);
      }
    });
    values.push(nodeId);
    await pool.execute(`UPDATE compilation_nodes SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.getNodeById(nodeId);
  },

  // 获取单个节点
  async getNodeById(nodeId) {
    const pool = await getPool();
    const [rows] = await pool.execute('SELECT * FROM compilation_nodes WHERE id = ?', [nodeId]);
    return rows[0] || null;
  },

  // 删除节点（递归删除子节点+文件）
  async deleteNode(nodeId) {
    const pool = await getPool();
    const toDelete = [];

    const collect = async (id) => {
      toDelete.push(id);
      const [children] = await pool.execute('SELECT id FROM compilation_nodes WHERE parent_id = ?', [id]);
      for (const c of children) await collect(c.id);
    };
    await collect(nodeId);

    for (const id of toDelete) {
      const node = await this.getNodeById(id);
      if (node?.file_path) {
        try { fs.unlinkSync(node.file_path); } catch (_) {}
      }
    }

    const placeholders = toDelete.map(() => '?').join(',');
    await pool.execute(`DELETE FROM compilation_nodes WHERE id IN (${placeholders})`, toDelete);
    return true;
  },

  // 上传文件到节点
  async attachFile(nodeId, file) {
    const pool = await getPool();
    const storedName = `${Date.now()}-${uuidv4().substring(0, 8)}${path.extname(file.originalname)}`;
    const uploadDir = path.join(process.cwd(), 'uploads', 'compilations');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    const filePath = path.join(uploadDir, storedName);

    // 移动临时文件
    fs.writeFileSync(filePath, fs.readFileSync(file.path));
    fs.unlinkSync(file.path);

    // 提取内容
    const contentExtracted = await extractText(filePath, file.originalname);
    const contentText = contentExtracted
      .replace(/[#*_`~\[\]()]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // 把当前节点转为文件集合（类型改为folder，存储文件信息在扩展字段）
    await pool.execute(
      `UPDATE compilation_nodes SET
       file_original_name = ?,
       file_stored_name = ?,
       file_path = ?,
       file_size = ?,
       content_extracted = ?,
       content_text = ?,
       char_count = ?
       WHERE id = ?`,
      [file.originalname, storedName, filePath, file.size, contentExtracted, contentText, contentText.length, nodeId]
    );

    // 解析文件内部的标题结构，自动创建子节点
    const headings = parseHeadingsFromText(contentText);
    const createdChildren = [];
    const node = await this.getNodeById(nodeId);
    const compilationId = node?.compilation_id;
    for (let i = 0; i < headings.length; i++) {
      const h = headings[i];
      const childId = uuidv4();
      const nextPos = i + 1 < headings.length ? headings[i + 1].position : contentText.length;
      const childContent = contentText.substring(h.position, nextPos).trim();
      await pool.execute(
        `INSERT INTO compilation_nodes (id, compilation_id, parent_id, title, node_type, sort_order, content_text, char_count)
         VALUES (?, ?, ?, ?, 'file', ?, ?, ?)`,
        [childId, compilationId, nodeId, h.title, i, childContent.substring(0, 5000), childContent.length]
      );
      createdChildren.push({ id: childId, title: h.title, char_count: childContent.length });
    }

    const updated = await this.getNodeById(nodeId);
    return { ...updated, autoChildren: createdChildren };
  },

  // 获取节点的原始文件路径（供PDF预览）
  getFilePath(nodeId) {
    return this.getNodeById(nodeId);
  },

  // 为汇编生成知识库条目
  async generateKnowledgeBase(compilationId) {
    const pool = await getPool();
    const nodes = await this.getNodes(compilationId);
    const fileNodes = nodes.filter(n => n.node_type === 'file' && n.content_text);
    let imported = 0;

    for (const node of fileNodes) {
      if (!node.content_text || node.content_text.length < 10) continue;
      try {
        await pool.execute(
          `INSERT INTO knowledge_base (id, question, answer, category, char_count)
           VALUES (?, ?, ?, ?, ?)`,
          [uuidv4(), node.title, node.content_text.substring(0, 5000), '汇编录入', node.char_count]
        );
        imported++;
      } catch (e) {
        console.error('[Compilations] KB写入失败:', e.message);
      }
    }

    return { imported, total: fileNodes.length };
  }
};

export default compilationRepository;
