// 法规变更检测服务
// 当新法规导入时，对比已有法规，识别新增/修改/冲突

import { getPool } from '../models/mysqlModel.js';
import { changelogRepository, procurementTypeRepository, procurementMethodRepository } from '../models/procurementModel.js';
import { ragService } from './ragService.js';
import { v4 as uuidv4 } from 'uuid';

export const changelogService = {
  // 从 Word 导入时检测变更
  async detectChanges(documentId, newChunks) {
    const changes = [];
    const existingTypes = await procurementTypeRepository.getAll();
    const existingMethods = await procurementMethodRepository.getAll();

    // 1. LLM 从新导入内容中识别采购类型和方式
    const detected = await this.detectTypesAndMethods(newChunks);

    // 2. 对比类型：新增的类型
    for (const dt of detected.types) {
      const match = existingTypes.find(t =>
        t.code === dt.code || t.name === dt.name
      );
      if (!match) {
        changes.push({
          id: uuidv4(),
          document_id: documentId,
          change_type: 'add',
          title: `新采购类型: ${dt.name}`,
          content_summary: `从法规中检测到新的采购类型【${dt.name}】（编码:${dt.code}）`,
          detected_types: [dt],
          detected_methods: []
        });
      }
    }

    // 3. 对比方式：新增的方式
    for (const dm of detected.methods) {
      const match = existingMethods.find(m =>
        m.code === dm.code || m.name === dm.name
      );
      if (!match) {
        changes.push({
          id: uuidv4(),
          document_id: documentId,
          change_type: 'add',
          title: `新采购方式: ${dm.name}`,
          content_summary: `从法规中检测到新的采购方式【${dm.name}】（编码:${dm.code}）`,
          detected_types: [],
          detected_methods: [dm]
        });
      }
    }

    // 4. 对比法规内容：检测是否有修改或冲突
    const existingRegs = await this.getExistingRegulations();
    for (const chunk of newChunks) {
      // 简单相似度检测：标题相似度
      for (const existing of existingRegs) {
        const similarity = this.titleSimilarity(chunk.title || '', existing.title);
        if (similarity > 0.7 && similarity < 1.0) {
          // 可能的内容更新
          changes.push({
            id: uuidv4(),
            document_id: documentId,
            regulation_id: existing.id,
            change_type: 'update',
            title: `法规可能更新: ${existing.title}`,
            content_summary: `检测到相似法规【${existing.title}】，新版本内容可能有更新`,
            old_version: existing.title + ': ' + existing.content?.substring(0, 200),
            new_version: chunk.title + ': ' + chunk.content?.substring(0, 200),
            detected_types: detected.types,
            detected_methods: detected.methods
          });
        }
      }
    }

    // 写入 changelog 表
    const saved = [];
    for (const change of changes) {
      const r = await changelogRepository.create(change);
      saved.push(r);
    }

    return saved;
  },

  // 用 LLM 从 chunks 中识别采购类型和方式
  async detectTypesAndMethods(chunks) {
    const combined = chunks
      .slice(0, 10) // 最多取10段，避免token过多
      .map(c => `【${c.title || '未命名'}】\n${(c.content || '').substring(0, 500)}`)
      .join('\n\n---\n\n');

    const prompt = `你是一个政府采购法规专家。从以下法规文本中，识别出：
1. 采购类型（如：物资采购、服务采购、工程采购、IT采购等，以及可能的新类型）
2. 采购方式（如：公开招标、邀请招标、竞争性谈判、单一来源采购、询价采购等）

请以JSON格式输出：
{
  "types": [{"name": "类型名称", "code": "类型编码(英文缩写)"}],
  "methods": [{"name": "方式名称", "code": "方式编码(英文缩写)"}]
}

只输出JSON，不要其他文字。`;

    try {
      const text = await ragService.callLLM(prompt + '\n\n=== 法规文本 ===\n' + combined.substring(0, 4000));
      const jsonMatch = (typeof text === 'string' ? text : text.message || '').match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          types: parsed.types || [],
          methods: parsed.methods || []
        };
      }
    } catch (err) {
      console.error('LLM检测类型/方式失败:', err.message);
    }

    return { types: [], methods: [] };
  },

  async getExistingRegulations() {
    const pool = await getPool();
    const [rows] = await pool.execute(
      'SELECT id, title, content FROM regulations LIMIT 500'
    );
    return rows;
  },

  titleSimilarity(a, b) {
    const setA = new Set((a || '').toLowerCase().split(''));
    const setB = new Set((b || '').toLowerCase().split(''));
    const intersection = [...setA].filter(c => setB.has(c)).length;
    const union = new Set([...setA, ...setB]).size;
    return union === 0 ? 0 : intersection / union;
  },

  // 获取待审核变更
  async getPendingChanges() {
    return await changelogRepository.getPending();
  },

  // 审核变更：批准
  async approveChange(changeId, notes) {
    const change = await changelogRepository.getAll({ limit: 100 });
    const target = (await changelogRepository.getPending()).find(c => c.id === changeId);
    if (!target) throw new Error('变更记录不存在');

    // 如果是新增类型，写入 procurement_types 表
    if (target.change_type === 'add' && target.detected_types?.length > 0) {
      for (const t of target.detected_types) {
        await procurementTypeRepository.create({
          name: t.name,
          code: t.code,
          description: `从法规「${target.title}」中自动识别`
        });
      }
    }

    // 如果是新增方式，写入 procurement_methods 表
    if (target.change_type === 'add' && target.detected_methods?.length > 0) {
      for (const m of target.detected_methods) {
        await procurementMethodRepository.create({
          name: m.name,
          code: m.code,
          description: `从法规「${target.title}」中自动识别`
        });
      }
    }

    await changelogRepository.approve(changeId, notes);
    return { success: true };
  },

  // 审核变更：拒绝
  async rejectChange(changeId, notes) {
    await changelogRepository.reject(changeId, notes || '');
    return { success: true };
  }
};

export default changelogService;
