import { extractQuestionSlots } from './src/services/questionSlotExtractor.js';
import assert from 'node:assert/strict';

const cases = [
  '150万元采购电脑应该采用什么采购方式？',
  '上海目录内1.5百万服务器采购走什么方式，是否单一来源？',
  '500000元软件系统项目需要哪些材料？',
  '紧急进口涉密办公设备采购有什么合规风险？',
  '工程采购流程怎么走？'
];

for (const question of cases) {
  console.log(JSON.stringify({ question, slots: extractQuestionSlots(question) }, null, 2));
}

const computerSlots = extractQuestionSlots('150万元采购电脑应该采用什么采购方式？');
assert.equal(computerSlots.category, 'goods');
assert.equal(computerSlots.procurementObject.objectType, 'computer_equipment');
assert.ok(computerSlots.procurementObject.procurementNature.includes('office_equipment'));
assert.equal(computerSlots.flags.officeEquipment, true);

const renovationSlots = extractQuestionSlots('150万元整修营房应该采用什么采购方式？');
assert.equal(renovationSlots.category, 'engineering');
assert.equal(renovationSlots.procurementObject.objectType, 'renovation_repair_project');
assert.ok(renovationSlots.procurementObject.procurementNature.includes('renovation_repair'));

const objectCases = [
  ['采购打印机和扫描仪', 'goods', 'office_equipment', 'office_equipment'],
  ['采购办公桌椅和文件柜', 'goods', 'office_furniture', 'office_furniture'],
  ['采购公务用车', 'goods', 'vehicle', 'vehicle_purchase'],
  ['采购空调等通用设备', 'goods', 'general_equipment', 'general_equipment'],
  ['采购医疗专用设备', 'goods', 'special_equipment', 'special_equipment'],
  ['采购复印纸和硒鼓耗材', 'goods', 'consumables', 'consumables'],
  ['物业服务采购流程怎么走？', 'service', 'property_service', 'property_service'],
  ['绿化养护服务采购需要哪些材料？', 'service', 'green_maintenance_service', 'green_maintenance'],
  ['系统运维服务采购有什么合规风险？', 'service', 'operations_maintenance_service', 'operations_maintenance'],
  ['咨询服务采用什么采购方式？', 'service', 'consulting_service', 'consulting_service'],
  ['财务审计服务采购需要哪些材料？', 'service', 'audit_service', 'audit_service'],
  ['资产评估服务采购流程怎么走？', 'service', 'appraisal_service', 'appraisal_service'],
  ['业务培训服务采购', 'service', 'training_service', 'training_service'],
  ['食堂餐饮服务采购', 'service', 'catering_service', 'catering_service'],
  ['安保服务采购', 'service', 'security_service', 'security_service'],
  ['新建仓库工程采购方式', 'engineering', 'new_construction_project', 'new_construction'],
  ['办公楼施工项目采购流程', 'engineering', 'construction_project', 'construction_project'],
  ['会议室装修工程采购', 'engineering', 'renovation_repair_project', 'renovation_repair'],
  ['围墙修缮工程采购', 'engineering', 'renovation_repair_project', 'renovation_repair'],
  ['营房维修改造项目采购', 'engineering', 'renovation_repair_project', 'renovation_repair'],
  ['绿化工程施工采购', 'engineering', 'green_engineering_project', 'green_engineering'],
  ['软件开发采购需要哪些材料？', 'it', 'it_software_system', 'it_project'],
  ['管理平台建设采购方式', 'it', 'it_platform', 'platform_project'],
  ['网络设备采购流程', 'it', 'it_network', 'network_project'],
  ['服务器和存储设备采购', 'it', 'it_server_hardware', 'it_hardware']
];

for (const [question, category, objectType, nature] of objectCases) {
  const slots = extractQuestionSlots(question);
  assert.equal(slots.category, category, question);
  assert.equal(slots.procurementObject.objectType, objectType, question);
  assert.ok(slots.procurementObject.procurementNature.includes(nature), question);
  assert.ok(slots.procurementObject.primaryCategory, question);
  assert.ok(slots.procurementObject.objectName, question);
  assert.ok(slots.procurementObject.confidence > 0, question);
  assert.ok(slots.procurementObject.matchedKeywords.length > 0, question);
}

const greenAmbiguousSlots = extractQuestionSlots('营区绿化采购应该采用什么采购方式？');
assert.equal(greenAmbiguousSlots.category, 'ambiguous');
assert.equal(greenAmbiguousSlots.procurementObject.objectType, 'ambiguous_green_project');
assert.ok(greenAmbiguousSlots.procurementObject.procurementNature.includes('possible_service'));
assert.ok(greenAmbiguousSlots.procurementObject.procurementNature.includes('possible_engineering'));
assert.ok(greenAmbiguousSlots.procurementObject.matchedKeywords.includes('营区绿化'));

const guidedComputerQuestion = '我想判断采购方式；采购对象属于货物或设备；北京地区；未纳入集中采购目录；暂不清楚本级公开招标数额标准；无应急、涉密、进口、单一来源等特殊情形；我想买一批电脑，150万左右，应该如何采购？';
const guidedComputerSlots = extractQuestionSlots(guidedComputerQuestion);
assert.equal(guidedComputerSlots.intent, 'choose_procurement_method');
assert.equal(guidedComputerSlots.amount.valueYuan, 1500000);
assert.equal(guidedComputerSlots.category, 'goods');
assert.equal(guidedComputerSlots.procurementObject.objectType, 'computer_equipment');
assert.equal(guidedComputerSlots.flags.computer, true);
assert.equal(guidedComputerSlots.flags.officeEquipment, true);
assert.equal(guidedComputerSlots.flags.urgent, false);
assert.equal(guidedComputerSlots.flags.singleSource, false);
assert.equal(guidedComputerSlots.flags.imported, false);
assert.equal(guidedComputerSlots.flags.confidential, false);
assert.equal(guidedComputerSlots.missingFields.includes('region'), false);
assert.equal(guidedComputerSlots.missingFields.includes('catalogStatus'), false);

assert.equal(extractQuestionSlots('不涉密，也不是进口产品').flags.confidential, false);
assert.equal(extractQuestionSlots('不涉密，也不是进口产品').flags.imported, false);
assert.equal(extractQuestionSlots('确有不可替代专利，只能单一来源采购').flags.singleSource, true);
