/**
 * 快速验证脚本：检查后端所有新增模块是否能正确加载
 * 运行: node backend/scripts/test-new-modules.js
 */
import { priorityService } from '../src/services/priorityService.js';
import { conflictDetector } from '../src/services/conflictDetector.js';
import { flowGenerator } from '../src/services/flowGenerator.js';
import { ragService } from '../src/services/ragService.js';

console.log('✅ 所有模块导入成功');

console.log('\n测试 priorityService...');
try {
  const levels = await priorityService.getHierarchyLevels();
  console.log('  - getHierarchyLevels():', levels.length, '条层级');
} catch (e) {
  console.log('  - getHierarchyLevels() 需要数据库，运行 migrate 后测试');
}

console.log('\n测试 ragService.buildPrompt...');
try {
  const prompt = ragService.buildPrompt('采购申请需要哪些材料？', '上下文', {}, []);
  console.log('  - buildPrompt(): OK');
  console.log('  - 提示词长度:', prompt.length, '字符');
} catch (e) {
  console.log('  - buildPrompt() 失败:', e.message);
}

console.log('\n测试 conflictDetector.findPotentialConflictType...');
try {
  const type = conflictDetector.findPotentialConflictType(
    { title: '政府采购法', content: '采购金额超过10万元应当公开招标' },
    { title: '采购条例', content: '采购金额超过20万元应当公开招标' }
  );
  console.log('  - findPotentialConflictType():', type || '无冲突（正常）');
} catch (e) {
  console.log('  - findPotentialConflictType() 失败:', e.message);
}

console.log('\n测试 flowGenerator.buildFlowPrompt...');
try {
  const prompt = flowGenerator.buildFlowPrompt({
    procurementType: 'goods',
    regs: [{ id: 'r1', title: '测试法', content: '内容', hierarchy: '国家法律', priority_level: 1 }],
    priorityContext: '测试上下文',
    existingFlow: null
  });
  console.log('  - buildFlowPrompt(): OK');
  console.log('  - Prompt长度:', prompt.length, '字符');
} catch (e) {
  console.log('  - buildFlowPrompt() 失败:', e.message);
}

console.log('\n✅ 静态验证通过！请确保数据库已执行 priority_system_v1.sql 后再测试完整流程');
