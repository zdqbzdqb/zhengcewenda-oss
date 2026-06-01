#!/bin/bash
# ============================================
# Database Index Migration Verification Script
# Task 1.1 - Database Index Optimization
# ============================================

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
DB_NAME="policy_guide"
DB_USER="root"
BACKUP_DIR="./backups"
RESULTS_DIR="./test_results"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

echo "============================================"
echo "Database Index Migration Verification"
echo "Task 1.1 - Database Index Optimization"
echo "Timestamp: $TIMESTAMP"
echo "============================================"
echo ""

# Create directories
mkdir -p "$BACKUP_DIR"
mkdir -p "$RESULTS_DIR"

# Function to execute SQL and check result
execute_sql() {
    local sql_file=$1
    local output_file=$2
    echo -e "${YELLOW}Executing: $sql_file${NC}"
    mysql -u "$DB_USER" -p "$DB_NAME" < "$sql_file" > "$output_file" 2>&1
    if [ $? -eq 0 ]; then
        echo -e "${GREEN}✓ Success${NC}"
        return 0
    else
        echo -e "${RED}✗ Failed${NC}"
        cat "$output_file"
        return 1
    fi
}

# Step 1: Backup database
echo "Step 1: Backing up database..."
BACKUP_FILE="$BACKUP_DIR/backup_before_index_$TIMESTAMP.sql"
mysqldump -u "$DB_USER" -p "$DB_NAME" > "$BACKUP_FILE"
if [ $? -eq 0 ]; then
    echo -e "${GREEN}✓ Backup created: $BACKUP_FILE${NC}"
else
    echo -e "${RED}✗ Backup failed. Aborting.${NC}"
    exit 1
fi
echo ""

# Step 2: Check current index status
echo "Step 2: Checking current index status..."
mysql -u "$DB_USER" -p "$DB_NAME" -e "
SELECT
    TABLE_NAME,
    COUNT(DISTINCT INDEX_NAME) as index_count
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = '$DB_NAME'
    AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks')
GROUP BY TABLE_NAME;
" > "$RESULTS_DIR/indexes_before_$TIMESTAMP.txt"
echo -e "${GREEN}✓ Current indexes saved to: $RESULTS_DIR/indexes_before_$TIMESTAMP.txt${NC}"
echo ""

# Step 3: Run performance test BEFORE migration
echo "Step 3: Running performance test BEFORE migration..."
PERF_BEFORE="$RESULTS_DIR/performance_before_$TIMESTAMP.txt"
execute_sql "database/migrations/001_test_performance.sql" "$PERF_BEFORE"
echo ""

# Step 4: Apply indexes
echo "Step 4: Applying database indexes..."
read -p "Proceed with index migration? (y/n) " -n 1 -r
echo ""
if [[ $REPLY =~ ^[Yy]$ ]]; then
    MIGRATION_LOG="$RESULTS_DIR/migration_log_$TIMESTAMP.txt"
    execute_sql "database/migrations/001_add_indexes.sql" "$MIGRATION_LOG"
    echo ""
else
    echo -e "${YELLOW}Migration cancelled by user.${NC}"
    exit 0
fi

# Step 5: Verify indexes were created
echo "Step 5: Verifying indexes were created..."
mysql -u "$DB_USER" -p "$DB_NAME" -e "
SELECT
    TABLE_NAME,
    INDEX_NAME,
    INDEX_TYPE,
    GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = '$DB_NAME'
    AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks')
    AND INDEX_NAME LIKE 'idx_%'
GROUP BY TABLE_NAME, INDEX_NAME, INDEX_TYPE
ORDER BY TABLE_NAME, INDEX_NAME;
" > "$RESULTS_DIR/indexes_after_$TIMESTAMP.txt"

# Check if new indexes exist
NEW_INDEX_COUNT=$(grep -c "idx_regulations_type_level\|idx_regulations_clause\|idx_regulations_content_ngram\|idx_knowledge_parent\|idx_knowledge_import_level\|idx_knowledge_regulation\|idx_process_category_order\|idx_qa_user_time\|idx_import_status_time" "$RESULTS_DIR/indexes_after_$TIMESTAMP.txt" || true)

if [ "$NEW_INDEX_COUNT" -ge 9 ]; then
    echo -e "${GREEN}✓ All 9 indexes created successfully${NC}"
else
    echo -e "${RED}✗ Warning: Expected 9 indexes, found $NEW_INDEX_COUNT${NC}"
fi
echo ""

# Step 6: Run performance test AFTER migration
echo "Step 6: Running performance test AFTER migration..."
PERF_AFTER="$RESULTS_DIR/performance_after_$TIMESTAMP.txt"
execute_sql "database/migrations/001_test_performance.sql" "$PERF_AFTER"
echo ""

# Step 7: Compare performance
echo "Step 7: Comparing performance results..."
COMPARISON_FILE="$RESULTS_DIR/performance_comparison_$TIMESTAMP.txt"
echo "Performance Comparison Report" > "$COMPARISON_FILE"
echo "Generated: $TIMESTAMP" >> "$COMPARISON_FILE"
echo "========================================" >> "$COMPARISON_FILE"
echo "" >> "$COMPARISON_FILE"
echo "BEFORE Migration:" >> "$COMPARISON_FILE"
grep -A 5 "测试" "$PERF_BEFORE" >> "$COMPARISON_FILE" || true
echo "" >> "$COMPARISON_FILE"
echo "AFTER Migration:" >> "$COMPARISON_FILE"
grep -A 5 "测试" "$PERF_AFTER" >> "$COMPARISON_FILE" || true

echo -e "${GREEN}✓ Comparison saved to: $COMPARISON_FILE${NC}"
echo ""

# Step 8: Check index sizes
echo "Step 8: Checking index sizes..."
mysql -u "$DB_USER" -p "$DB_NAME" -e "
SELECT
    TABLE_NAME,
    ROUND(DATA_LENGTH / 1024 / 1024, 2) AS data_size_mb,
    ROUND(INDEX_LENGTH / 1024 / 1024, 2) AS index_size_mb,
    ROUND((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024, 2) AS total_size_mb,
    ROUND(INDEX_LENGTH / DATA_LENGTH * 100, 2) AS index_ratio_percent
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = '$DB_NAME'
    AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks')
ORDER BY total_size_mb DESC;
" > "$RESULTS_DIR/index_sizes_$TIMESTAMP.txt"

echo -e "${GREEN}✓ Index sizes saved to: $RESULTS_DIR/index_sizes_$TIMESTAMP.txt${NC}"
cat "$RESULTS_DIR/index_sizes_$TIMESTAMP.txt"
echo ""

# Step 9: Summary
echo "============================================"
echo "Migration Verification Complete"
echo "============================================"
echo ""
echo "Files generated:"
echo "  - Backup: $BACKUP_FILE"
echo "  - Indexes before: $RESULTS_DIR/indexes_before_$TIMESTAMP.txt"
echo "  - Indexes after: $RESULTS_DIR/indexes_after_$TIMESTAMP.txt"
echo "  - Performance before: $PERF_BEFORE"
echo "  - Performance after: $PERF_AFTER"
echo "  - Comparison: $COMPARISON_FILE"
echo "  - Index sizes: $RESULTS_DIR/index_sizes_$TIMESTAMP.txt"
echo ""
echo "Next steps:"
echo "  1. Review performance comparison in: $COMPARISON_FILE"
echo "  2. Verify index sizes are <50% of table size"
echo "  3. Test application functionality"
echo "  4. If issues found, rollback with:"
echo "     mysql -u $DB_USER -p $DB_NAME < database/migrations/001_rollback.sql"
echo ""
echo -e "${GREEN}✓ Verification complete!${NC}"
