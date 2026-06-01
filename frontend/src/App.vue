<template>
  <el-container class="app-container">
    <el-header class="app-header">
      <div class="header-content">
        <div class="logo">
          <el-icon size="24"><Document /></el-icon>
          <span>采购流程政策指导系统</span>
        </div>
        <nav class="nav-menu">
          <router-link to="/" class="nav-link">
            <el-icon><HomeFilled /></el-icon>
            首页
          </router-link>
          <router-link to="/process" class="nav-link">
            <el-icon><Share /></el-icon>
            流程图
          </router-link>
          <router-link to="/qa" class="nav-link">
            <el-icon><ChatDotRound /></el-icon>
            政策问答
          </router-link>
          <router-link to="/admin" class="nav-link">
            <el-icon><Setting /></el-icon>
            管理
          </router-link>
        </nav>
        <div class="user-area">
          <template v-if="isAdmin">
            <span class="admin-badge">
              <el-icon><User /></el-icon> 管理员
            </span>
            <el-button size="small" type="danger" @click="handleLogout" plain>退出</el-button>
          </template>
          <template v-else>
            <router-link to="/login" class="nav-link login-link">
              <el-icon><User /></el-icon> 登录
            </router-link>
          </template>
        </div>
      </div>
    </el-header>
    
    <el-main id="main-content" class="app-main">
      <router-view />
    </el-main>
    
    <el-footer class="app-footer">
      <p>© 2026 采购流程政策指导系统 | 技术支持：内部开发</p>
    </el-footer>
  </el-container>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { Document, HomeFilled, Share, ChatDotRound, Setting, User } from '@element-plus/icons-vue';

const router = useRouter();
const isAdmin = ref(false);

onMounted(() => {
  const user = localStorage.getItem('user');
  if (user) {
    const parsed = JSON.parse(user);
    isAdmin.value = parsed.role === 'admin';
  }
});

const handleLogout = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  isAdmin.value = false;
  ElMessage.success('已退出登录');
  router.push('/');
};
</script>

<style scoped>
.app-container {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.app-header {
  background: linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%);
  color: white;
  padding: 0;
  height: 64px;
  line-height: 64px;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.05) inset,
              0px 4px 12px rgba(0, 0, 0, 0.15),
              0px 8px 24px rgba(0, 0, 0, 0.08);
  border-bottom: none;
  backdrop-filter: blur(12px);
  position: sticky;
  top: 0;
  z-index: 100;
}

.header-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: 100%;
  max-width: 1400px;
  margin: 0 auto;
  padding: 0 24px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.03em;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
}

.logo .el-icon {
  color: #667eea;
  filter: drop-shadow(0 2px 4px rgba(102, 126, 234, 0.3));
}

.nav-menu {
  display: flex;
  gap: 8px;
}

.nav-link {
  display: flex;
  align-items: center;
  gap: 6px;
  color: rgba(255, 255, 255, 0.7);
  text-decoration: none;
  font-size: 14px;
  font-weight: 500;
  padding: 8px 14px;
  border-radius: 8px;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  letter-spacing: -0.01em;
}

.nav-link:hover {
  color: white;
  background: rgba(255, 255, 255, 0.08);
  transform: translateY(-1px);
}

.nav-link.router-link-active {
  color: white;
  background: rgba(102, 126, 234, 0.2);
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.3),
              0 2px 8px rgba(102, 126, 234, 0.15);
}

.nav-link.router-link-active::after {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 14px;
  right: 14px;
  height: 2px;
  background: linear-gradient(90deg, #667eea, #764ba2);
  border-radius: 2px;
  box-shadow: 0 2px 4px rgba(102, 126, 234, 0.3);
}

.user-area {
  display: flex;
  align-items: center;
  gap: 12px;
}

.admin-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: white;
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.3) 0%, rgba(118, 75, 162, 0.3) 100%);
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid rgba(102, 126, 234, 0.4);
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.2),
              0 2px 8px rgba(102, 126, 234, 0.15);
}

.login-link {
  display: flex;
  align-items: center;
  gap: 6px;
  color: rgba(255, 255, 255, 0.8);
  text-decoration: none;
  font-size: 14px;
  font-weight: 500;
  padding: 8px 14px;
  border-radius: 8px;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.login-link:hover {
  background: rgba(102, 126, 234, 0.15);
  color: white;
  transform: translateY(-1px);
}

.app-main {
  flex: 1;
  background: linear-gradient(180deg, #fafbfc 0%, #f5f7fa 100%);
  padding: 24px;
  min-height: calc(100vh - 64px - 40px);
}

.app-footer {
  text-align: center;
  color: #6b7280;
  font-size: 12px;
  padding: 16px 24px;
  background: linear-gradient(135deg, #ffffff 0%, #f9fafb 100%);
  border-top: 1px solid #e5e7eb;
  box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.03);
}
</style>
