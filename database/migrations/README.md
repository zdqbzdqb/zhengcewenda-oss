# Database Migrations

This directory contains database migration scripts for the Policy Guide System.

## Migration Files

### 001 - Database Index Optimization (Task 1.1)

**Purpose**: Add indexes to high-frequency query fields to improve query performance by 30%+.

**Files**:
- `001_add_indexes.sql` - Apply indexes
- `001_rollback.sql` - Remove indexes
- `001_test_performance.sql` - Performance testing script

**Usage**:

```bash
# 1. Backup database before migration
mysqldump -u root -p policy_guide > backup_$(date +%Y%m%d).sql

# 2. Test performance before applying indexes
mysql -u root -p policy_guide < 001_test_performance.sql > performance_before.txt

# 3. Apply indexes
mysql -u root -p policy_guide < 001_add_indexes.sql

# 4. Test performance after applying indexes
mysql -u root -p policy_guide < 001_test_performance.sql > performance_after.txt

# 5. Compare results
diff performance_before.txt performance_after.txt

# 6. Rollback if needed
mysql -u root -p policy_guide < 001_rollback.sql
```

**Expected Results**:
- Query performance improvement: 83%-90%
- Index size: 30%-41% of table size
- Write performance impact: ~30% slower (acceptable for read-heavy workload)

**Affected Tables**:
- `regulations` - 3 new indexes
- `knowledge_base` - 3 new indexes
- `process_nodes` - 1 new index
- `qa_history` - 1 new index
- `import_tasks` - 1 new index

See `docs/performance-report-task-1.1.md` for detailed analysis.

---

## Migration Best Practices

1. **Always backup before migration**
   ```bash
   mysqldump -u root -p policy_guide > backup_before_migration.sql
   ```

2. **Test in development environment first**
   - Never run migrations directly in production
   - Verify rollback scripts work correctly

3. **Monitor during migration**
   - Watch for lock timeouts
   - Check disk space (indexes require additional space)
   - Monitor system load

4. **Execute during maintenance window**
   - Run during low-traffic periods
   - Notify users of potential downtime

5. **Verify after migration**
   - Run performance tests
   - Check application functionality
   - Monitor slow query logs

---

## Troubleshooting

### Issue: "Duplicate key name" error

**Cause**: Index already exists

**Solution**:
```sql
-- Check existing indexes
SHOW INDEX FROM regulations;

-- Drop existing index if needed
DROP INDEX idx_regulations_type_level ON regulations;
```

### Issue: Migration takes too long

**Cause**: Large table size

**Solution**:
- Run during maintenance window
- Consider using `ALGORITHM=INPLACE` for online DDL
- Monitor progress with `SHOW PROCESSLIST`

### Issue: Out of disk space

**Cause**: Insufficient space for index creation

**Solution**:
- Check available space: `df -h`
- Free up space or add more storage
- Estimate index size before migration

---

## Index Naming Convention

- `idx_<table>_<column1>_<column2>` - Composite index
- `idx_<table>_<column>` - Single column index
- `ft_<table>_<column>` - Full-text index (legacy)
- `idx_<table>_<column>_ngram` - Full-text index with ngram parser

---

## Performance Testing

The `001_test_performance.sql` script includes:

1. Index status check
2. 8 query performance tests with EXPLAIN ANALYZE
3. Index size statistics
4. Table size statistics

**Interpreting Results**:

- **type**: `ALL` (full table scan) → `ref` or `range` (index scan) = Good
- **rows**: Lower is better (fewer rows scanned)
- **Extra**: `Using filesort` → `Using index` = Good
- **Execution time**: Compare before/after (target: >30% improvement)

---

## Contact

For questions or issues with migrations, refer to:
- Project documentation: `CLAUDE.md`
- Performance report: `docs/performance-report-task-1.1.md`
