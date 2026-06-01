<template>
  <div class="procurement-type-page">
    <!-- 头部 -->
    <div class="page-header">
      <div class="header-left">
        <el-button text @click="$router.back()">
          <el-icon><ArrowLeft /></el-icon>
          返回
        </el-button>
        <div class="type-title">
          <span class="type-icon">{{ typeData.icon }}</span>
          <h2>{{ typeData.name }}</h2>
        </div>
      </div>
    </div>

    <div class="page-content">
      <!-- 基本信息 -->
      <el-card class="info-card">
        <template #header>
          <div class="card-header">
            <h3>📌 基本信息</h3>
          </div>
        </template>
        <div class="info-grid">
          <div class="info-item">
            <div class="info-label">适用范围</div>
            <div class="info-value">{{ typeData.scope }}</div>
          </div>
          <div class="info-item">
            <div class="info-label">金额阈值</div>
            <div class="info-value">{{ typeData.threshold || '无特殊限制' }}</div>
          </div>
          <div class="info-item">
            <div class="info-label">平均周期</div>
            <div class="info-value">{{ typeData.avg_duration }} 天</div>
          </div>
          <div class="info-item">
            <div class="info-label">适用流程</div>
            <div class="info-value">
              <el-tag :type="getCategoryType(typeData.process_category)">
                {{ getCategoryName(typeData.process_category) }}
              </el-tag>
            </div>
          </div>
        </div>
        <div class="info-desc">
          <div class="info-label">简要描述</div>
          <div class="info-value">{{ typeData.description }}</div>
        </div>
      </el-card>

      <!-- 法规依据 -->
      <el-card class="info-card">
        <template #header>
          <div class="card-header">
            <h3>⚖️ 法规依据</h3>
          </div>
        </template>
        <div class="legal-list">
          <el-tag v-for="law in typeData.legal_basis" :key="law" type="info" effect="plain" class="legal-tag">
            {{ law }}
          </el-tag>
        </div>
      </el-card>

      <!-- 采购流程 -->
      <el-card class="info-card">
        <template #header>
          <div class="card-header">
            <h3>📊 采购流程</h3>
          </div>
        </template>
        <div class="process-steps">
          <div v-for="(step, index) in typeData.features" :key="index" class="process-step">
            <div class="step-number">{{ index + 1 }}</div>
            <div class="step-line" v-if="index < typeData.features.length - 1"></div>
            <div class="step-name">{{ step }}</div>
          </div>
        </div>
      </el-card>

      <!-- 必需资料 -->
      <el-card class="info-card">
        <template #header>
          <div class="card-header">
            <h3>📄 必需资料</h3>
          </div>
        </template>
        <div class="docs-list">
          <div v-for="doc in typeData.required_docs" :key="doc" class="doc-item">
            <el-icon class="doc-icon"><Document /></el-icon>
            <span>{{ doc }}</span>
          </div>
        </div>
      </el-card>

      <!-- 相关流程 -->
      <el-card class="info-card">
        <template #header>
          <div class="card-header">
            <h3>🔗 相关流程</h3>
          </div>
        </template>
        <div class="related-flows">
          <el-button type="primary" @click="$router.push('/process?category=' + typeData.process_category)">
            查看 {{ getCategoryName(typeData.process_category) }} 流程图 →
          </el-button>
        </div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowLeft, Document } from '@element-plus/icons-vue';
import api from '../api';

const route = useRoute();
const typeData = ref({
  id: '',
  name: '',
  icon: '📦',
  description: '',
  scope: '',
  threshold: '',
  legal_basis: [],
  features: [],
  avg_duration: 0,
  required_docs: [],
  process_category: ''
});

onMounted(async () => {
  const typeId = route.params.id || route.query.type;
  if (typeId) {
    try {
      const res = await api.getProcurementType(typeId);
      if (res.data.success) {
        typeData.value = res.data.data;
      }
    } catch (error) {
      console.error('加载采购类型失败:', error);
    }
  }
});

const getCategoryType = (category) => {
  const types = {
    open_tender: 'danger',
    competitive_negotiation: 'warning',
    inquiry: 'success',
    single_source: 'info'
  };
  return types[category] || 'info';
};

const getCategoryName = (category) => {
  const names = {
    open_tender: '公开招标',
    competitive_negotiation: '竞争性谈判',
    inquiry: '询价采购',
    single_source: '单一来源'
  };
  return names[category] || category;
};
</script>

<style scoped>
.procurement-type-page {
  max-width: 1000px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.type-title {
  display: flex;
  align-items: center;
  gap: 12px;
}

.type-icon {
  font-size: 32px;
}

.type-title h2 {
  margin: 0;
  font-size: 24px;
  color: #303133;
}

.page-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.info-card :deep(.el-card__header) {
  padding: 16px 20px;
  border-bottom: 1px solid #ebeef5;
}

.card-header h3 {
  margin: 0;
  font-size: 16px;
  color: #303133;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 20px;
  margin-bottom: 16px;
}

.info-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.info-label {
  font-size: 13px;
  color: #909399;
}

.info-value {
  font-size: 15px;
  color: #303133;
  font-weight: 500;
}

.info-desc {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 16px;
  border-top: 1px solid #ebeef5;
}

.legal-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.legal-tag {
  font-size: 13px;
}

.process-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.process-step {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #f5f7fa;
  padding: 10px 16px;
  border-radius: 8px;
}

.step-number {
  width: 24px;
  height: 24px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
}

.step-line {
  width: 20px;
  height: 2px;
  background: #dcdfe6;
}

.step-name {
  font-size: 14px;
  color: #303133;
}

.docs-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.doc-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  background: #f5f7fa;
  border-radius: 8px;
}

.doc-icon {
  color: #409eff;
  font-size: 18px;
}

.related-flows {
  padding: 10px 0;
}
</style>
