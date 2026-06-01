ALTER TABLE process_nodes ADD COLUMN is_current TINYINT DEFAULT 1 COMMENT '1=current,0=history' AFTER applicable_types;
ALTER TABLE process_nodes ADD COLUMN version INT DEFAULT 1 COMMENT 'flow version number' AFTER is_current;
UPDATE process_nodes SET is_current = 1, version = 1 WHERE is_current IS NULL OR is_current = 0;
