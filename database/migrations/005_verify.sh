#!/bin/bash
# 验证 Migration 005 实施完整性

echo "=========================================="
echo "验证 Migration 005: 密码策略增强"
echo "=========================================="
echo ""

# 颜色定义
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 检查计数
PASS=0
FAIL=0

check_file() {
    if [ -f "$1" ]; then
        echo -e "${GREEN}✓${NC} $1"
        ((PASS++))
    else
        echo -e "${RED}✗${NC} $1 (缺失)"
        ((FAIL++))
    fi
}

check_content() {
    if grep -q "$2" "$1" 2>/dev/null; then
        echo -e "${GREEN}✓${NC} $1 包含 '$3'"
        ((PASS++))
    else
        echo -e "${RED}✗${NC} $1 缺少 '$3'"
        ((FAIL++))
    fi
}

echo "[1/4] 检查数据库迁移文件..."
check_file "database/migrations/005_password_policy.sql"
check_file "database/migrations/005_rollback.sql"
check_file "database/migrations/005_test_migration.bat"
check_file "database/migrations/005_README.md"
echo ""

echo "[2/4] 检查后端文件..."
check_file "backend/src/utils/security.js"
check_content "backend/src/utils/security.js" "validatePassword" "validatePassword 函数"
check_content "backend/src/utils/security.js" "calculatePasswordStrength" "calculatePasswordStrength 函数"

check_file "backend/src/routes/auth.js"
check_content "backend/src/routes/auth.js" "change-password" "change-password 路由"
check_content "backend/src/routes/auth.js" "reset-password" "reset-password 路由"
check_content "backend/src/routes/auth.js" "requirePasswordChange" "requirePasswordChange 标志"
echo ""

echo "[3/4] 检查前端文件..."
check_file "frontend/src/components/ChangePassword.vue"
check_content "frontend/src/components/ChangePassword.vue" "password-strength" "密码强度指示器"
check_content "frontend/src/components/ChangePassword.vue" "isForced" "强制修改模式"

check_file "frontend/src/views/Login.vue"
check_content "frontend/src/views/Login.vue" "ChangePassword" "ChangePassword 组件"
check_content "frontend/src/views/Login.vue" "requirePasswordChange" "requirePasswordChange 检测"

check_file "frontend/src/views/Admin.vue"
check_content "frontend/src/views/Admin.vue" "修改密码" "修改密码按钮"
check_content "frontend/src/views/Admin.vue" "ChangePassword" "ChangePassword 组件"

check_file "frontend/src/api/index.js"
check_content "frontend/src/api/index.js" "changePassword" "changePassword API"
check_content "frontend/src/api/index.js" "resetPassword" "resetPassword API"
echo ""

echo "[4/4] 检查数据库迁移内容..."
check_content "database/migrations/005_password_policy.sql" "password_changed_at" "password_changed_at 字段"
check_content "database/migrations/005_password_policy.sql" "force_password_change" "force_password_change 字段"
check_content "database/migrations/005_password_policy.sql" "idx_force_password_change" "索引"
echo ""

echo "=========================================="
echo "验证结果"
echo "=========================================="
echo -e "通过: ${GREEN}${PASS}${NC}"
echo -e "失败: ${RED}${FAIL}${NC}"
echo ""

if [ $FAIL -eq 0 ]; then
    echo -e "${GREEN}✓ 所有检查通过！${NC}"
    echo ""
    echo "下一步："
    echo "1. 执行数据库迁移: mysql -u root -p policy_guide < database/migrations/005_password_policy.sql"
    echo "2. 重启后端服务: cd backend && npm start"
    echo "3. 重新构建前端: cd frontend && npm run build"
    echo "4. 测试功能"
    exit 0
else
    echo -e "${RED}✗ 发现 ${FAIL} 个问题，请检查！${NC}"
    exit 1
fi
