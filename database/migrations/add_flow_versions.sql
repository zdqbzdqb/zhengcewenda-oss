-- 采购指令系统 v3.8 迁移脚本
-- 执行时间: 2026-03-27
-- 描述: 为 process_nodes 表增加 is_current 和 version 字段，支持链路版本管理

USE policy_guide_v2;

-- Step 1: 新增字段
ALTER TABLE process_nodes
ADD COLUMN IF NOT EXISTS is_current TINYINT DEFAULT 1 COMMENT '是否为当前版本链路：1=当前，0=历史' AFTER applicable_types,
ADD COLUMN IF NOT EXISTS version INT DEFAULT 1 COMMENT '链路版本号，每次重新生成递增' AFTER is_current;

-- Step 2: 把所有已有节点标记为 version=1, is_current=1
UPDATE process_nodes SET is_current = 1, version = 1 WHERE is_current IS NULL OR is_current = 0;

-- Step 3: 验证
DESCRIBE process_nodes;

-- Step 4: 记录当前版本
SELECT
  MAX(version) as current_version,
  COUNT(*) as total_nodes,
  SUM(is_current = 1) as current_nodes
FROM process_nodes;
