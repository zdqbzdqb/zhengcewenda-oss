/**
 * 测试法规版本管理迁移脚本
 *
 * 用途：验证数据库迁移是否成功执行
 */

import { getPool } from '../src/models/mysqlModel.js';

async function testMigration() {
  console.log('开始测试法规版本管理迁移...\n');

  const pool = await getPool();

  try {
    // 1. 检查 regulations 表是否有新字段
    console.log('1. 检查 regulations 表结构...');
    const [columns] = await pool.execute(
      `SHOW COLUMNS FROM regulations WHERE Field IN ('version', 'status', 'effective_date_v2', 'superseded_by', 'revision_notes')`
    );

    const expectedFields = ['version', 'status', 'effective_date_v2', 'superseded_by', 'revision_notes'];
    const foundFields = columns.map(c => c.Field);

    console.log('   预期字段:', expectedFields);
    console.log('   找到字段:', foundFields);

    const missingFields = expectedFields.filter(f => !foundFields.includes(f));
    if (missingFields.length > 0) {
      console.log('   ❌ 缺少字段:', missingFields);
      console.log('   请先运行迁移脚本: mysql -u root -p < database/migrations/002_regulation_versioning.sql\n');
      return false;
    }
    console.log('   ✅ 所有字段已添加\n');

    // 2. 检查索引
    console.log('2. 检查索引...');
    const [indexes] = await pool.execute(
      `SHOW INDEX FROM regulations WHERE Key_name IN ('idx_regulations_status', 'idx_regulations_version', 'idx_regulations_superseded_by')`
    );

    const expectedIndexes = ['idx_regulations_status', 'idx_regulations_version', 'idx_regulations_superseded_by'];
    const foundIndexes = [...new Set(indexes.map(i => i.Key_name))];

    console.log('   预期索引:', expectedIndexes);
    console.log('   找到索引:', foundIndexes);

    const missingIndexes = expectedIndexes.filter(i => !foundIndexes.includes(i));
    if (missingIndexes.length > 0) {
      console.log('   ⚠️  缺少索引:', missingIndexes);
    } else {
      console.log('   ✅ 所有索引已创建\n');
    }

    // 3. 检查 regulation_versions 表
    console.log('3. 检查 regulation_versions 表...');
    const [versionTableExists] = await pool.execute(
      `SHOW TABLES LIKE 'regulation_versions'`
    );

    if (versionTableExists.length === 0) {
      console.log('   ❌ regulation_versions 表不存在\n');
      return false;
    }
    console.log('   ✅ regulation_versions 表已创建\n');

    // 4. 检查 regulation_changelog 表
    console.log('4. 检查 regulation_changelog 表...');
    const [changelogTableExists] = await pool.execute(
      `SHOW TABLES LIKE 'regulation_changelog'`
    );

    if (changelogTableExists.length === 0) {
      console.log('   ❌ regulation_changelog 表不存在\n');
      return false;
    }
    console.log('   ✅ regulation_changelog 表已创建\n');

    // 5. 检查现有数据是否已更新
    console.log('5. 检查现有数据...');
    const [regulations] = await pool.execute(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN version IS NOT NULL THEN 1 ELSE 0 END) as with_version,
              SUM(CASE WHEN status IS NOT NULL THEN 1 ELSE 0 END) as with_status
       FROM regulations`
    );

    const stats = regulations[0];
    console.log(`   总法规数: ${stats.total}`);
    console.log(`   有版本号: ${stats.with_version}`);
    console.log(`   有状态: ${stats.with_status}`);

    if (stats.total > 0 && (stats.with_version === 0 || stats.with_status === 0)) {
      console.log('   ⚠️  部分数据未初始化，请检查迁移脚本\n');
    } else if (stats.total > 0) {
      console.log('   ✅ 现有数据已初始化\n');
    } else {
      console.log('   ℹ️  暂无法规数据\n');
    }

    // 6. 测试状态枚举值
    console.log('6. 测试状态枚举值...');
    const [statusColumn] = await pool.execute(
      `SHOW COLUMNS FROM regulations WHERE Field = 'status'`
    );

    if (statusColumn.length > 0) {
      const enumValues = statusColumn[0].Type;
      console.log(`   状态字段类型: ${enumValues}`);

      if (enumValues.includes('active') && enumValues.includes('revised') && enumValues.includes('abolished')) {
        console.log('   ✅ 状态枚举值正确\n');
      } else {
        console.log('   ❌ 状态枚举值不完整\n');
        return false;
      }
    }

    console.log('========================================');
    console.log('✅ 迁移测试通过！版本管理功能已就绪。');
    console.log('========================================\n');

    return true;
  } catch (error) {
    console.error('❌ 测试失败:', error.message);
    return false;
  } finally {
    await pool.end();
  }
}

// 运行测试
testMigration().then(success => {
  process.exit(success ? 0 : 1);
});
