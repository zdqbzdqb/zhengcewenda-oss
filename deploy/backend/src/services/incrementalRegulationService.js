/**
 * 增量法规处理服务
 * 用于零星新增法规：直接整篇 LLM 提取关键信息 + 检测对现有链路的影响
 * 流程：上传 → LLM提取关键信息 → 生成变更记录 → 管理员确认 → 入库知识库
 */
import { getPool } from '../models/mysqlModel.js';
import { changelogRepository } from '../models/procurementModel.js';
import { ragService } from './ragService.js';
import ocrService from './ocrService.js';
import mammoth from 'mammoth';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

export const incrementalRegulationService = {

  /**
   * 处理增量法规：整篇直接 LLM 提取，不分块
   * @param {string} title - 法规标题
   * @param {string} filePath - 文件绝对路径（DOCX/PDF/图片等）
   * @param {string} fileExt - 文件扩展名（如 '.docx'）
   * @param {string} documentId - 来源文档ID（可选）
   * @returns {Object} 提取结果 + 变更记录
   */
  async processIncrementalRegulation(title, filePath, fileExt, documentId = null) {
    // 1. 提取文字（mammoth 优先，OCR 兜底）
    const content = await this._extractTextWithOcrFallback(filePath, fileExt);

    // 2. LLM 提取关键信息
    const extracted = await this.extractRegulationInfo(title, content);

    // 3. 生成变更记录（pending）
    const change = await changelogRepository.create({
      id: uuidv4(),
      document_id: documentId,
      change_type: 'add',
      title: title,
      content_summary: extracted.summary,
      old_version: '',
      new_version: extracted.summary,
      detected_types: extracted.applicable_types || [],
      detected_methods: extracted.applicable_methods || [],
    });

    return {
      change,
      extracted,
    };
  },

  /**
   * 提取文字：mammoth 优先，若提取结果 < 200 字则用 OCR 兜底
   * @param {string} filePath - 文件绝对路径
   * @param {string} fileExt - 扩展名（如 '.docx'）
   * @returns {Promise<string>} 提取的文字
   */
  async _extractTextWithOcrFallback(filePath, fileExt) {
    let mammothText = '';

    if (['.docx', '.doc'].includes(fileExt)) {
      try {
        const result = await mammoth.extractRawText({ path: filePath });
        mammothText = result.value || '';
        console.log(`[Incremental] mammoth 提取 ${filePath}，字数：${mammothText.length}`);
      } catch (mammothErr) {
        console.warn('[Incremental] mammoth 提取失败，将尝试 OCR:', mammothErr.message);
        mammothText = '';
      }
    } else if (fileExt === '.txt' || fileExt === '.md') {
      try {
        mammothText = fs.readFileSync(filePath, 'utf-8');
      } catch (e) {
        mammothText = '';
      }
    } else {
      // 其他格式（PDF/图片等）直接走 OCR
      mammothText = '';
    }

    // 如果 mammoth 提取结果少于 200 字，尝试 OCR 兜底
    if (mammothText.trim().length < 200) {
      console.log(`[Incremental] mammoth 提取字数不足（${mammothText.trim().length}），触发 OCR 兜底`);
      try {
        const ocrText = await ocrService.extractText(filePath, 90000);
        if (ocrText && ocrText.trim().length > mammothText.trim().length) {
          console.log(`[Incremental] OCR 成功，提取 ${ocrText.trim().length} 字`);
          return ocrText.trim();
        }
      } catch (ocrErr) {
        console.warn('[Incremental] OCR 兜底失败:', ocrErr.message);
        // OCR 也失败了，返回 mammoth 结果（哪怕字数少）
      }
    }

    return mammothText.trim();
  },

  /**
   * 用 LLM 整篇提取法规关键信息
   */
  async extractRegulationInfo(title, content) {
    // 截断到合理长度（LLM 处理能力）
    const truncated = content.length > 8000 ? content.substring(0, 8000) + '\n[内容已截断]' : content;

    const prompt = `你是一个政府采购法规专家。请分析以下法规，输出严格JSON：

=== 法规信息 ===
标题：${title}
内容：
${truncated}

请输出JSON（不要任何其他文字）：
{
  "summary": "30字内的核心内容概述",
  "applicable_types": ["goods", "service", "engineering", "it"],
  "applicable_methods": ["open_tender", "competitive_negotiation", "inquiry", "single_source"],
  "node_suggestions": [
    {
      "action": "add|modify|delete",
      "node_name": "节点名称（如：采购申请）",
      "applicable_type": "goods",
      "method": "open_tender",
      "changes": "具体改动描述",
      "description": "新节点描述",
      "owner_dept": "负责部门",
      "duration_days": 3,
      "required_docs": ["所需材料1"]
    }
  ],
  "knowledge_entries": [
    {
      "question": "知识条目标题",
      "answer": "详细解答（100-300字）",
      "category": "所属分类",
      "keywords": ["关键词1", "关键词2"],
      "procurement_type": "goods"
    }
  ],
  "key_provisions": ["核心条款1", "核心条款2"]
}`;

    try {
      const text = await ragService.callLLM(prompt);
      const raw = typeof text === 'string' ? text : (text.message || '');
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          summary: parsed.summary || '',
          applicable_types: parsed.applicable_types || [],
          applicable_methods: parsed.applicable_methods || [],
          node_suggestions: parsed.node_suggestions || [],
          knowledge_entries: parsed.knowledge_entries || [],
          key_provisions: parsed.key_provisions || [],
          llm_success: true,
          raw: raw.substring(0, 500)
        };
      }
    } catch (err) {
      console.error('[Incremental] LLM提取失败:', err.message);
    }

    // 兜底
    return {
      summary: title,
      applicable_types: [],
      applicable_methods: [],
      node_suggestions: [],
      knowledge_entries: [],
      key_provisions: [],
      llm_success: false
    };
  },

  /**
   * 确认变更：写入知识库 + 更新流程节点
   */
  async applyChange(changeId, approvedNodeSuggestions = []) {
    const { getPool } = await import('../models/mysqlModel.js');
    const pool = await getPool();

    // 获取变更记录
    const [rows] = await pool.execute(
      'SELECT * FROM regulation_changelog WHERE id = ?',
      [changeId]
    );
    if (!rows[0]) throw new Error('变更记录不存在');
    const change = rows[0];

    // 写入 knowledge_base（知识库树）
    const knowledgeConn = await pool.getConnection();
    try {
      await knowledgeConn.beginTransaction();

      // 找父节点：尝试找"政策法规"或根分类
      const [parents] = await knowledgeConn.execute(
        "SELECT id FROM knowledge_base WHERE parent_id IS NULL AND level=0 LIMIT 1"
      );
      let parentId = parents[0]?.id || null;
      let level = parentId ? 1 : 0;

      // 写入每条知识条目
      for (const entry of (change._extracted?.knowledge_entries || [])) {
        await knowledgeConn.execute(
          `INSERT INTO knowledge_base (id, question, answer, category, keywords, procurement_type, parent_id, level, sort_order, import_session)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            entry.question || entry.title || '未命名',
            entry.answer || '',
            entry.category || '新增法规',
            JSON.stringify(entry.keywords || []),
            entry.procurement_type || 'general',
            parentId,
            level + 1,
            Math.floor(Math.random() * 100),
            `incremental-${changeId}`
          ]
        );
      }

      // 如果 LLM 没有输出知识条目，至少写一条关于该法规本身的记录
      if (!change._extracted?.knowledge_entries?.length) {
        await knowledgeConn.execute(
          `INSERT INTO knowledge_base (id, question, answer, category, procurement_type, parent_id, level, sort_order, import_session)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            change.title,
            change.content_summary || '',
            '新增法规',
            'general',
            parentId,
            level + 1,
            0,
            `incremental-${changeId}`
          ]
        );
      }

      await knowledgeConn.commit();
    } finally {
      knowledgeConn.release();
    }

    // 更新变更记录状态为 approved
    await changelogRepository.approve(changeId, '已确认入库');

    return { success: true, message: '知识库已更新' };
  }
};

export default incrementalRegulationService;
