@echo off
REM ============================================
REM Database Index Migration Verification Script
REM Task 1.1 - Database Index Optimization
REM Windows Batch Version
REM ============================================

setlocal enabledelayedexpansion

REM Configuration
set DB_NAME=policy_guide
set DB_USER=root
set BACKUP_DIR=backups
set RESULTS_DIR=test_results
set TIMESTAMP=%date:~0,4%%date:~5,2%%date:~8,2%_%time:~0,2%%time:~3,2%%time:~6,2%
set TIMESTAMP=%TIMESTAMP: =0%

echo ============================================
echo Database Index Migration Verification
echo Task 1.1 - Database Index Optimization
echo Timestamp: %TIMESTAMP%
echo ============================================
echo.

REM Create directories
if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%"
if not exist "%RESULTS_DIR%" mkdir "%RESULTS_DIR%"

REM Step 1: Backup database
echo Step 1: Backing up database...
set BACKUP_FILE=%BACKUP_DIR%\backup_before_index_%TIMESTAMP%.sql
mysqldump -u %DB_USER% -p %DB_NAME% > "%BACKUP_FILE%"
if %errorlevel% equ 0 (
    echo [OK] Backup created: %BACKUP_FILE%
) else (
    echo [ERROR] Backup failed. Aborting.
    exit /b 1
)
echo.

REM Step 2: Check current index status
echo Step 2: Checking current index status...
mysql -u %DB_USER% -p %DB_NAME% -e "SELECT TABLE_NAME, COUNT(DISTINCT INDEX_NAME) as index_count FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = '%DB_NAME%' AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks') GROUP BY TABLE_NAME;" > "%RESULTS_DIR%\indexes_before_%TIMESTAMP%.txt"
echo [OK] Current indexes saved to: %RESULTS_DIR%\indexes_before_%TIMESTAMP%.txt
echo.

REM Step 3: Run performance test BEFORE migration
echo Step 3: Running performance test BEFORE migration...
set PERF_BEFORE=%RESULTS_DIR%\performance_before_%TIMESTAMP%.txt
mysql -u %DB_USER% -p %DB_NAME% < database\migrations\001_test_performance.sql > "%PERF_BEFORE%" 2>&1
if %errorlevel% equ 0 (
    echo [OK] Performance test completed
) else (
    echo [ERROR] Performance test failed
)
echo.

REM Step 4: Apply indexes
echo Step 4: Applying database indexes...
set /p CONFIRM="Proceed with index migration? (Y/N): "
if /i not "%CONFIRM%"=="Y" (
    echo Migration cancelled by user.
    exit /b 0
)

set MIGRATION_LOG=%RESULTS_DIR%\migration_log_%TIMESTAMP%.txt
mysql -u %DB_USER% -p %DB_NAME% < database\migrations\001_add_indexes.sql > "%MIGRATION_LOG%" 2>&1
if %errorlevel% equ 0 (
    echo [OK] Indexes applied successfully
) else (
    echo [ERROR] Index migration failed. Check log: %MIGRATION_LOG%
    exit /b 1
)
echo.

REM Step 5: Verify indexes were created
echo Step 5: Verifying indexes were created...
mysql -u %DB_USER% -p %DB_NAME% -e "SELECT TABLE_NAME, INDEX_NAME, INDEX_TYPE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = '%DB_NAME%' AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks') AND INDEX_NAME LIKE 'idx_%%' GROUP BY TABLE_NAME, INDEX_NAME, INDEX_TYPE ORDER BY TABLE_NAME, INDEX_NAME;" > "%RESULTS_DIR%\indexes_after_%TIMESTAMP%.txt"

REM Count new indexes
findstr /c:"idx_regulations_type_level" /c:"idx_regulations_clause" /c:"idx_regulations_content_ngram" /c:"idx_knowledge_parent" /c:"idx_knowledge_import_level" /c:"idx_knowledge_regulation" /c:"idx_process_category_order" /c:"idx_qa_user_time" /c:"idx_import_status_time" "%RESULTS_DIR%\indexes_after_%TIMESTAMP%.txt" > nul
if %errorlevel% equ 0 (
    echo [OK] New indexes created successfully
) else (
    echo [WARNING] Some indexes may be missing. Check: %RESULTS_DIR%\indexes_after_%TIMESTAMP%.txt
)
echo.

REM Step 6: Run performance test AFTER migration
echo Step 6: Running performance test AFTER migration...
set PERF_AFTER=%RESULTS_DIR%\performance_after_%TIMESTAMP%.txt
mysql -u %DB_USER% -p %DB_NAME% < database\migrations\001_test_performance.sql > "%PERF_AFTER%" 2>&1
if %errorlevel% equ 0 (
    echo [OK] Performance test completed
) else (
    echo [ERROR] Performance test failed
)
echo.

REM Step 7: Check index sizes
echo Step 7: Checking index sizes...
mysql -u %DB_USER% -p %DB_NAME% -e "SELECT TABLE_NAME, ROUND(DATA_LENGTH / 1024 / 1024, 2) AS data_size_mb, ROUND(INDEX_LENGTH / 1024 / 1024, 2) AS index_size_mb, ROUND((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024, 2) AS total_size_mb, ROUND(INDEX_LENGTH / DATA_LENGTH * 100, 2) AS index_ratio_percent FROM information_schema.TABLES WHERE TABLE_SCHEMA = '%DB_NAME%' AND TABLE_NAME IN ('regulations', 'knowledge_base', 'process_nodes', 'qa_history', 'import_tasks') ORDER BY total_size_mb DESC;" > "%RESULTS_DIR%\index_sizes_%TIMESTAMP%.txt"
echo [OK] Index sizes saved to: %RESULTS_DIR%\index_sizes_%TIMESTAMP%.txt
type "%RESULTS_DIR%\index_sizes_%TIMESTAMP%.txt"
echo.

REM Step 8: Summary
echo ============================================
echo Migration Verification Complete
echo ============================================
echo.
echo Files generated:
echo   - Backup: %BACKUP_FILE%
echo   - Indexes before: %RESULTS_DIR%\indexes_before_%TIMESTAMP%.txt
echo   - Indexes after: %RESULTS_DIR%\indexes_after_%TIMESTAMP%.txt
echo   - Performance before: %PERF_BEFORE%
echo   - Performance after: %PERF_AFTER%
echo   - Index sizes: %RESULTS_DIR%\index_sizes_%TIMESTAMP%.txt
echo.
echo Next steps:
echo   1. Compare performance before/after in the results directory
echo   2. Verify index sizes are less than 50%% of table size
echo   3. Test application functionality
echo   4. If issues found, rollback with:
echo      mysql -u %DB_USER% -p %DB_NAME% ^< database\migrations\001_rollback.sql
echo.
echo [OK] Verification complete!
echo.
pause
