<template>
  <div class="login-container">
    <div class="login-decoration">
      <div class="deco-circle deco-circle-1"></div>
      <div class="deco-circle deco-circle-2"></div>
      <div class="deco-circle deco-circle-3"></div>
    </div>
    <el-card class="login-card">
      <template #header>
        <div class="card-header">
          <div class="login-logo">
            <svg viewBox="0 0 48 48" width="48" height="48">
              <defs>
                <linearGradient id="logoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" style="stop-color:#667eea"/>
                  <stop offset="100%" style="stop-color:#764ba2"/>
                </linearGradient>
              </defs>
              <path d="M24 4L6 14v20l18 10 18-10V14L24 4z" fill="url(#logoGrad)"/>
              <path d="M24 12l-10 6v12l10 6 10-6V18l-10-6z" fill="rgba(255,255,255,0.3)"/>
              <path d="M24 16l-6 4v8l6 4 6-4v-8l-6-4z" fill="rgba(255,255,255,0.6)"/>
            </svg>
          </div>
          <h2>采购流程政策指导系统</h2>
          <p>管理员登录</p>
        </div>
      </template>

      <el-form :model="form" @submit.prevent="handleLogin" class="login-form">
        <el-form-item>
          <el-input v-model="form.username" placeholder="用户名" prefix-icon="User" size="large" />
        </el-form-item>

        <el-form-item>
          <el-input v-model="form.password" type="password" placeholder="密码" prefix-icon="Lock" size="large" show-password @keyup.enter="handleLogin" />
        </el-form-item>

        <el-form-item>
          <el-button type="primary" size="large" class="login-btn" @click="handleLogin" :loading="loading">
            登 录
          </el-button>
        </el-form-item>
      </el-form>

      <div class="login-tip">
        <p>默认管理员账号: admin / admin123</p>
      </div>
    </el-card>

    <!-- 强制修改密码对话框 -->
    <ChangePassword
      v-model:visible="showPasswordChange"
      :is-forced="true"
      @success="handlePasswordChangeSuccess"
    />
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { ElMessage } from 'element-plus';
import api from '@/api';
import ChangePassword from '@/components/ChangePassword.vue';

const router = useRouter();
const route = useRoute();
const form = ref({ username: '', password: '' });
const loading = ref(false);
const showPasswordChange = ref(false);

const handleLogin = async () => {
  if (!form.value.username || !form.value.password) {
    ElMessage.warning('请输入用户名和密码');
    return;
  }

  loading.value = true;
  try {
    const res = await api.login(form.value.username, form.value.password);
    if (res.data.success) {
      localStorage.setItem('token', res.data.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.data.user));

      // 检查是否需要强制修改密码
      if (res.data.data.requirePasswordChange) {
        ElMessage.warning('首次登录需要修改密码');
        showPasswordChange.value = true;
      } else {
        ElMessage.success('登录成功');
        router.push(route.query.redirect || '/');
      }
    } else {
      ElMessage.error(res.data.error || '登录失败');
    }
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '登录失败，请检查用户名和密码');
  } finally {
    loading.value = false;
  }
};

const handlePasswordChangeSuccess = () => {
  ElMessage.success('密码修改成功，正在跳转...');
  setTimeout(() => {
    router.push(route.query.redirect || '/');
  }, 1000);
};
</script>

<style scoped>
.login-container {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%);
  position: relative;
  overflow: hidden;
}

.login-decoration {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
}

.deco-circle {
  position: absolute;
  border-radius: 50%;
  animation: float 8s ease-in-out infinite;
}

.deco-circle-1 {
  top: -10%;
  right: -5%;
  width: 400px;
  height: 400px;
  background: radial-gradient(circle, rgba(102, 126, 234, 0.15) 0%, transparent 70%);
  animation-delay: 0s;
}

.deco-circle-2 {
  bottom: -15%;
  left: -10%;
  width: 500px;
  height: 500px;
  background: radial-gradient(circle, rgba(118, 75, 162, 0.1) 0%, transparent 70%);
  animation-delay: -3s;
}

.deco-circle-3 {
  top: 30%;
  right: 15%;
  width: 200px;
  height: 200px;
  background: radial-gradient(circle, rgba(102, 126, 234, 0.08) 0%, transparent 70%);
  animation-delay: -5s;
}

@keyframes float {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-20px) scale(1.05); }
}

.login-card {
  width: 420px;
  border-radius: 20px;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1),
              0px 8px 32px rgba(0, 0, 0, 0.25),
              0px 16px 48px rgba(0, 0, 0, 0.12);
  border: none;
  backdrop-filter: blur(12px);
  background: rgba(255, 255, 255, 0.98);
  position: relative;
  z-index: 10;
}

.login-card :deep(.el-card__header) {
  border-bottom: none;
  padding: 32px 32px 0;
}

.login-card :deep(.el-card__body) {
  padding: 24px 32px 32px;
}

.card-header {
  text-align: center;
}

.login-logo {
  margin: 0 auto 16px;
  width: 64px;
  height: 64px;
  filter: drop-shadow(0 4px 8px rgba(102, 126, 234, 0.3));
}

.card-header h2 {
  margin: 0 0 8px;
  font-size: 22px;
  font-weight: 700;
  color: #1f2937;
  letter-spacing: -0.03em;
}

.card-header p {
  margin: 0;
  font-size: 14px;
  color: #6b7280;
}

.login-form {
  margin-top: 24px;
}

.login-form :deep(.el-input__wrapper) {
  border-radius: 12px;
  padding: 12px 16px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 1px 2px rgba(0, 0, 0, 0.04);
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.login-form :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.2),
              0px 2px 4px rgba(0, 0, 0, 0.06);
}

.login-form :deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.4),
              0px 4px 12px rgba(102, 126, 234, 0.15);
}

.login-btn {
  width: 100%;
  height: 48px;
  border-radius: 12px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.05em;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border: none;
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3);
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.login-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(102, 126, 234, 0.4);
}

.login-btn:active {
  transform: translateY(0);
}

.login-tip {
  text-align: center;
  color: #9ca3af;
  font-size: 12px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid #f3f4f6;
}
</style>
