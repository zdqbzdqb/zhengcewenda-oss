<template>
  <el-dialog
    v-model="dialogVisible"
    :title="isForced ? '首次登录需修改密码' : '修改密码'"
    width="500px"
    :close-on-click-modal="false"
    :close-on-press-escape="!isForced"
    :show-close="!isForced"
  >
    <el-form :model="form" :rules="rules" ref="formRef" label-width="100px">
      <el-form-item label="旧密码" prop="oldPassword" v-if="!isReset">
        <el-input
          v-model="form.oldPassword"
          type="password"
          placeholder="请输入旧密码"
          show-password
          autocomplete="current-password"
        />
      </el-form-item>

      <el-form-item label="新密码" prop="newPassword">
        <el-input
          v-model="form.newPassword"
          type="password"
          placeholder="请输入新密码"
          show-password
          autocomplete="new-password"
          @input="checkPasswordStrength"
        />
      </el-form-item>

      <el-form-item label="密码强度" v-if="form.newPassword">
        <div class="password-strength">
          <div class="strength-bar">
            <div
              class="strength-fill"
              :class="strengthClass"
              :style="{ width: strengthPercent + '%' }"
            ></div>
          </div>
          <span class="strength-text" :class="strengthClass">
            {{ strengthText }}
          </span>
        </div>
      </el-form-item>

      <el-form-item label="确认密码" prop="confirmPassword">
        <el-input
          v-model="form.confirmPassword"
          type="password"
          placeholder="请再次输入新密码"
          show-password
          autocomplete="new-password"
        />
      </el-form-item>

      <el-alert
        title="密码复杂度要求"
        type="info"
        :closable="false"
        class="password-tips"
      >
        <ul>
          <li>最小长度8位</li>
          <li>必须包含数字和字母</li>
          <li>不能与用户名相同</li>
          <li>建议：包含特殊字符，长度12位以上</li>
        </ul>
      </el-alert>
    </el-form>

    <template #footer>
      <span class="dialog-footer">
        <el-button @click="handleCancel" v-if="!isForced">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="loading">
          确认修改
        </el-button>
      </span>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { ElMessage } from 'element-plus';
import api from '@/api';

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  isForced: {
    type: Boolean,
    default: false
  },
  isReset: {
    type: Boolean,
    default: false
  },
  targetUserId: {
    type: String,
    default: ''
  }
});

const emit = defineEmits(['update:visible', 'success']);

const dialogVisible = computed({
  get: () => props.visible,
  set: (val) => emit('update:visible', val)
});

const formRef = ref(null);
const form = ref({
  oldPassword: '',
  newPassword: '',
  confirmPassword: ''
});

const loading = ref(false);
const passwordStrength = ref({
  strength: 'weak',
  score: 0,
  tips: []
});

// 表单验证规则
const validateOldPassword = (rule, value, callback) => {
  if (!props.isReset && !value) {
    callback(new Error('请输入旧密码'));
  } else {
    callback();
  }
};

const validateNewPassword = (rule, value, callback) => {
  if (!value) {
    callback(new Error('请输入新密码'));
  } else if (value.length < 8) {
    callback(new Error('密码长度至少为8位'));
  } else if (!/\d/.test(value) || !/[a-zA-Z]/.test(value)) {
    callback(new Error('密码必须同时包含数字和字母'));
  } else {
    callback();
  }
};

const validateConfirmPassword = (rule, value, callback) => {
  if (!value) {
    callback(new Error('请再次输入新密码'));
  } else if (value !== form.value.newPassword) {
    callback(new Error('两次输入的密码不一致'));
  } else {
    callback();
  }
};

const rules = {
  oldPassword: [{ validator: validateOldPassword, trigger: 'blur' }],
  newPassword: [{ validator: validateNewPassword, trigger: 'blur' }],
  confirmPassword: [{ validator: validateConfirmPassword, trigger: 'blur' }]
};

// 计算密码强度
const checkPasswordStrength = () => {
  const password = form.value.newPassword;
  if (!password) {
    passwordStrength.value = { strength: 'weak', score: 0, tips: [] };
    return;
  }

  let score = 0;
  const tips = [];

  // 长度评分
  if (password.length >= 8) score += 20;
  if (password.length >= 12) score += 20;
  if (password.length >= 16) score += 10;

  // 字符类型评分
  if (/[a-z]/.test(password)) score += 15;
  if (/[A-Z]/.test(password)) score += 15;
  if (/\d/.test(password)) score += 15;
  if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) score += 15;

  // 生成提示
  if (password.length < 8) tips.push('密码长度至少8位');
  if (!/\d/.test(password)) tips.push('建议包含数字');
  if (!/[a-zA-Z]/.test(password)) tips.push('建议包含字母');
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    tips.push('建议包含特殊字符');
  }
  if (password.length < 12) tips.push('建议密码长度12位以上');

  // 确定强度等级
  let strength = 'weak';
  if (score >= 80) strength = 'strong';
  else if (score >= 50) strength = 'medium';

  passwordStrength.value = { strength, score, tips };
};

const strengthClass = computed(() => {
  return `strength-${passwordStrength.value.strength}`;
});

const strengthText = computed(() => {
  const map = {
    weak: '弱',
    medium: '中',
    strong: '强'
  };
  return map[passwordStrength.value.strength] || '弱';
});

const strengthPercent = computed(() => {
  return Math.min(100, passwordStrength.value.score);
});

// 提交表单
const handleSubmit = async () => {
  if (!formRef.value) return;

  try {
    await formRef.value.validate();
  } catch (error) {
    return;
  }

  loading.value = true;
  try {
    if (props.isReset) {
      // 管理员重置密码
      await api.resetPassword(props.targetUserId, form.value.newPassword, false);
      ElMessage.success('密码重置成功');
    } else {
      // 用户修改自己的密码
      await api.changePassword(form.value.oldPassword, form.value.newPassword);
      ElMessage.success('密码修改成功');
    }

    emit('success');
    dialogVisible.value = false;
    resetForm();
  } catch (error) {
    ElMessage.error(error.response?.data?.error || '操作失败');
  } finally {
    loading.value = false;
  }
};

// 取消操作
const handleCancel = () => {
  if (props.isForced) {
    ElMessage.warning('首次登录必须修改密码');
    return;
  }
  dialogVisible.value = false;
  resetForm();
};

// 重置表单
const resetForm = () => {
  form.value = {
    oldPassword: '',
    newPassword: '',
    confirmPassword: ''
  };
  passwordStrength.value = { strength: 'weak', score: 0, tips: [] };
  formRef.value?.clearValidate();
};

// 监听对话框关闭，重置表单
watch(dialogVisible, (val) => {
  if (!val) {
    resetForm();
  }
});
</script>

<style scoped>
.password-strength {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
}

.strength-bar {
  flex: 1;
  height: 8px;
  background: #f0f0f0;
  border-radius: 4px;
  overflow: hidden;
}

.strength-fill {
  height: 100%;
  transition: all 0.3s ease;
  border-radius: 4px;
}

.strength-fill.strength-weak {
  background: linear-gradient(90deg, #f56c6c, #f78989);
}

.strength-fill.strength-medium {
  background: linear-gradient(90deg, #e6a23c, #ebb563);
}

.strength-fill.strength-strong {
  background: linear-gradient(90deg, #67c23a, #85ce61);
}

.strength-text {
  font-size: 14px;
  font-weight: 600;
  min-width: 30px;
}

.strength-text.strength-weak {
  color: #f56c6c;
}

.strength-text.strength-medium {
  color: #e6a23c;
}

.strength-text.strength-strong {
  color: #67c23a;
}

.password-tips {
  margin-top: 16px;
}

.password-tips ul {
  margin: 8px 0 0 0;
  padding-left: 20px;
}

.password-tips li {
  line-height: 1.8;
  font-size: 13px;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}
</style>
