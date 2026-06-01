-- 采购指令系统 v3.7 迁移脚本
-- 执行时间: 2026-03-27
-- 描述: 为 procurement_methods 表增加 amount_threshold 字段，存储类型×方法的金额阈值

USE policy_guide_v2;

-- Step 1: 新增 amount_threshold 字段（JSON格式，存 {type: "阈值", ...}）
ALTER TABLE procurement_methods
ADD COLUMN IF NOT EXISTS amount_threshold JSON COMMENT '金额阈值，格式: {"goods": "≥200万元", "service": "≥100万元", ...}' AFTER description;

-- Step 2: 为现有5种采购方式初始化默认值
-- 注意：amount_threshold 存的是该方式对各采购类型的金额阈值（类型→阈值字符串）
UPDATE procurement_methods SET amount_threshold = JSON_OBJECT(
  'goods', '≥200万元',
  'service', '≥100万元',
  'engineering', '≥60万元',
  'it', '≥100万元',
  'office', '≥20万元'
) WHERE id = 'open_tender';

UPDATE procurement_methods SET amount_threshold = JSON_OBJECT(
  'goods', '≥200万元',
  'service', '≥100万元',
  'engineering', '≥60万元',
  'it', '≥100万元',
  'office', '≥20万元'
) WHERE id = 'invite_tender';

UPDATE procurement_methods SET amount_threshold = JSON_OBJECT(
  'goods', '100-200万元',
  'service', '50-100万元',
  'engineering', '30-60万元',
  'it', '50-100万元',
  'office', '10-20万元'
) WHERE id = 'competitive_negotiation';

UPDATE procurement_methods SET amount_threshold = JSON_OBJECT(
  'goods', '≤100万元',
  'service', '≤50万元',
  'engineering', '≤30万元',
  'it', '≤50万元',
  'office', '≤10万元'
) WHERE id = 'inquiry';

UPDATE procurement_methods SET amount_threshold = JSON_OBJECT(
  'goods', '特殊情形',
  'service', '特殊情形',
  'engineering', '特殊情形',
  'it', '特殊情形',
  'office', '特殊情形'
) WHERE id = 'single_source';

-- Step 3: 确保新方式创建时有默认值（修改create函数，但实际上层代码会处理）
-- 验证：
SELECT id, name, code, amount_threshold FROM procurement_methods;
