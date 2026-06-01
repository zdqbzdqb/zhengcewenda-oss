<template>
  <div class="flow-generate-page">
    <div class="page-header">
      <h2><el-icon><MagicStick /></el-icon>智能链路生成</h2>
      <p>基于法规库，为特定采购类型和采购方式生成精准流程链路</p>
    </div>

    <el-steps :active="step" finish-status="success" align-center style="margin-bottom: 32px;">
      <el-step title="选择类型" />
      <el-step title="生成预览" />
      <el-step title="确认应用" />
    </el-steps>

    <!-- ========== Step 1: 选采购类型 + 采购方式 ========== -->
    <el-card v-if="step === 0" class="step-card">
      <template #header><h3>选择采购类型和采购方式</h3></template>

      <div class="section-label">第一步：选择采购类型 *</div>
      <el-row :gutter="16" style="margin-bottom: 32px;">
        <el-col :span="12" v-for="t in procurementTypes" :key="t.id">
          <div
            class="type-card"
            :class="{ active: form.procurementType === t.id }"
            @click="selectType(t.id)"
          >
            <div class="type-icon">{{ t.icon }}</div>
            <div class="type-name">{{ t.name }}</div>
            <div class="type-scope">{{ t.scope }}</div>
          </div>
        </el-col>
      </el-row>

      <template v-if="form.procurementType">
        <div class="section-label">第二步：选择采购方式 *</div>
        <div class="budget-grid">
          <div
            v-for="m in currentMethods"
            :key="m.id"
            class="budget-card"
            :class="{ active: form.methodCategory === m.category }"
            @click="selectMethod(m)"
          >
            <div class="budget-amount">{{ m.amount }}</div>
            <div class="budget-name">{{ m.name }}</div>
          </div>
        </div>
      </template>

      <template v-if="form.methodCategory">
        <div class="section-label">重点法规（可选）</div>
        <p class="field-hint">指定本次生成必须引用的法规，不选则按优先级自动选取</p>
        <el-select
          v-model="form.focusRegulations"
          multiple
          placeholder="选择重点法规"
          style="width: 100%;"
          collapse-tags
          collapse-tags-tooltip
          filterable
        >
          <el-option
            v-for="reg in regulationList"
            :key="reg.id"
            :label="`[${getHierarchyLabel(reg.hierarchy)}] ${reg.title}`"
            :value="String(reg.id)"
          >
            <span style="font-size: 12px; color: #909399;">{{ getHierarchyLabel(reg.hierarchy) }}</span>
            <span style="margin-left: 8px;">{{ reg.title }}</span>
          </el-option>
        </el-select>

        <div style="text-align: center; margin-top: 32px;">
          <el-button type="primary" size="large" @click="startGenerate" :loading="generating">
            开始生成 <el-icon><MagicStick /></el-icon>
          </el-button>
        </div>
      </template>
    </el-card>

    <!-- ========== Step 2: 生成中 ========== -->
    <el-card v-if="step === 1 && generating" class="step-card">
      <div class="generating-content">
        <el-icon class="is-loading" size="56" color="#409eff"><Loading /></el-icon>
        <h3>正在分析法规库，生成链路...</h3>
        <p>预计需要 30 秒 ~ 2 分钟</p>
        <div class="gen-params">
          <el-tag type="success">{{ currentTypeName }} + {{ currentMethodName }}</el-tag>
        </div>
      </div>
    </el-card>

    <!-- ========== Step 2: 预览结果 ========== -->
    <template v-if="step === 1 && !generating && result">
      <el-card class="step-card">
        <template #header>
          <div class="result-header">
            <div>
              <span class="flow-name">{{ result.flow?.flow_name }}</span>
              <el-tag type="success" size="small" style="margin-left: 12px;">{{ currentTypeName }}</el-tag>
              <el-tag type="info" size="small" style="margin-left: 4px;">{{ currentMethodName }}</el-tag>
            </div>
            <el-tag v-if="result.conflict_count > 0" type="warning" size="large">
              ⚠️ {{ result.conflict_count }} 个待处理项
            </el-tag>
          </div>
        </template>

        <div class="flow-summary">{{ result.flow?.summary }}</div>

        <div class="nodes-preview">
          <h4>生成的链路节点</h4>
          <el-timeline>
            <el-timeline-item
              v-for="(node, idx) in result.flow?.nodes"
              :key="node.id"
              :color="getNodeColor(node.type)"
            >
              <div class="node-item">
                <div class="node-header">
                  <el-tag size="small" :type="getNodeTypeTag(node.type)">{{ node.type }}</el-tag>
                  <strong>{{ node.name }}</strong>
                </div>
                <div class="node-desc">{{ node.detail || node.description }}</div>
                <div class="node-meta">
                  <span>📌 {{ node.owner_dept }}</span>
                  <span>⏱ {{ node.duration_days }}天</span>
                </div>
                <div class="node-regs" v-if="node.regulations?.length">
                  <el-tag
                    v-for="rid in node.regulations"
                    :key="rid"
                    size="small"
                    :type="getRegTagType(rid)"
                  >
                    {{ getRegShortTitle(rid) }}
                  </el-tag>
                </div>
              </div>
            </el-timeline-item>
          </el-timeline>
        </div>

        <div v-if="result.conflicts?.length" class="conflict-section">
          <h4>⚠️ 待处理项</h4>
          <el-alert
            v-for="c in result.conflicts"
            :key="c.message"
            :title="c.message"
            type="warning"
            show-icon
            style="margin-bottom: 8px;"
          />
        </div>

        <div style="text-align: center; margin-top: 32px;">
          <el-button @click="resetForm" size="large">取消</el-button>
          <el-button type="primary" size="large" @click="applyResult" :loading="applying">
            <el-icon><Check /></el-icon>确认应用到流程图
          </el-button>
        </div>
      </el-card>
    </template>

    <!-- ========== Step 3: 完成 ========== -->
    <el-card v-if="step === 2" class="step-card">
      <div class="success-content">
        <el-icon size="72" color="#67c23a"><CircleCheck /></el-icon>
        <h3>链路已成功应用！</h3>
        <p>请前往「流程图」页面查看</p>
        <el-button type="primary" size="large" @click="goToProcess">
          前往流程图 <el-icon><ArrowRight /></el-icon>
        </el-button>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { MagicStick, Loading, CircleCheck, ArrowRight, Check } from '@element-plus/icons-vue';
import { useRouter } from 'vue-router';
import api from '../api';

const router = useRouter();
const step = ref(0);
const generating = ref(false);
const applying = ref(false);
const result = ref(null);
const regulationList = ref([]);

const form = reactive({
  procurementType: '',
  methodCategory: '',
  focusRegulations: []
});

const procurementTypes = [
  { id: 'goods', name: '物资采购', icon: '📦', scope: '办公设备、家具、日用品' },
  { id: 'service', name: '服务采购', icon: '🛠️', scope: '咨询、运维、培训、安保' },
  { id: 'engineering', name: '工程采购', icon: '🏗️', scope: '基建、维修、装修、绿化' },
  { id: 'it', name: 'IT采购', icon: '💻', scope: '硬件、软件、系统集成' }
];

const methodsByType = {
  goods: [
    { id: 'goods_open', amount: '≥200万', name: '公开招标', category: 'open_tender' },
    { id: 'goods_comp', amount: '100-200万', name: '竞争性谈判', category: 'competitive_negotiation' },
    { id: 'goods_inquiry', amount: '≤100万', name: '询价采购', category: 'inquiry' },
    { id: 'goods_single', amount: '特殊情形', name: '单一来源', category: 'single_source' }
  ],
  service: [
    { id: 'service_open', amount: '≥100万', name: '公开招标', category: 'open_tender' },
    { id: 'service_comp', amount: '50-100万', name: '竞争性谈判', category: 'competitive_negotiation' },
    { id: 'service_inquiry', amount: '≤50万', name: '询价采购', category: 'inquiry' },
    { id: 'service_single', amount: '特殊情形', name: '单一来源', category: 'single_source' }
  ],
  engineering: [
    { id: 'engineering_open', amount: '≥60万', name: '公开招标', category: 'open_tender' },
    { id: 'engineering_comp', amount: '30-60万', name: '竞争性谈判', category: 'competitive_negotiation' },
    { id: 'engineering_inquiry', amount: '≤30万', name: '询价采购', category: 'inquiry' },
    { id: 'engineering_single', amount: '特殊情形', name: '单一来源', category: 'single_source' }
  ],
  it: [
    { id: 'it_open', amount: '≥200万', name: '公开招标', category: 'open_tender' },
    { id: 'it_comp', amount: '100-200万', name: '竞争性谈判', category: 'competitive_negotiation' },
    { id: 'it_inquiry', amount: '≤100万', name: '询价采购', category: 'inquiry' },
    { id: 'it_single', amount: '特殊情形', name: '单一来源', category: 'single_source' }
  ]
};

const currentMethods = computed(() => {
  return methodsByType[form.procurementType] || [];
});

const currentTypeName = computed(() => {
  return procurementTypes.find(t => t.id === form.procurementType)?.name || '';
});

const currentMethodName = computed(() => {
  for (const m of currentMethods.value) {
    if (m.category === form.methodCategory) return m.name;
  }
  return '';
});

const selectType = (typeId) => {
  form.procurementType = typeId;
  form.methodCategory = '';
  form.focusRegulations = [];
};

const selectMethod = (m) => {
  form.methodCategory = m.category;
};

const getHierarchyLabel = (h) => {
  const map = { national_law: '国家法律', admin_regulation: '行政法规', dept_rule: '部门规章', local_regulation: '地方性法规', internal: '内部制度' };
  return map[h] || h;
};

const getNodeColor = (type) => {
  const m = { start: '#67c23a', step: '#409eff', decision: '#e6a23c', end: '#f56c6c' };
  return m[type] || '#409eff';
};

const getNodeTypeTag = (type) => {
  const m = { start: 'success', step: 'primary', decision: 'warning', end: 'danger' };
  return m[type] || 'info';
};

const getRegTagType = (id) => {
  const rid = String(id);
  const r = regulationList.value.find(reg => String(reg.id) === rid);
  if (!r) return 'info';
  const m = { national_law: 'success', admin_regulation: 'primary', dept_rule: 'warning', local_regulation: 'info', internal: 'info' };
  return m[r.hierarchy] || 'info';
};

const getRegShortTitle = (id) => {
  const rid = String(id);
  const r = regulationList.value.find(reg => String(reg.id) === rid);
  return r ? r.title.substring(0, 12) : id;
};

const loadRegulations = async () => {
  try {
    const res = await api.getRegulationsByPriority();
    if (res.data.success) regulationList.value = res.data.data;
  } catch (e) {}
};

const startGenerate = async () => {
  if (!form.procurementType || !form.methodCategory) {
    return ElMessage.warning('请先选择采购类型和采购方式');
  }
  generating.value = true;
  step.value = 1;
  result.value = null;

  try {
    const res = await api.generateFlow({
      procurement_type: form.procurementType,
      price_range: form.procurementType + '_' + form.methodCategory,
      focus_regulations: form.focusRegulations.map(String)
    });

    if (res.data.success) {
      result.value = res.data.data;
      generating.value = false;
    } else {
      ElMessage.error(res.data.error || '生成失败');
      step.value = 0;
      generating.value = false;
    }
  } catch (e) {
    ElMessage.error('生成失败: ' + e.message);
    step.value = 0;
    generating.value = false;
  }
};

const applyResult = async () => {
  if (!result.value?.task_id) return;
  applying.value = true;
  try {
    await api.applyFlowTask(
      result.value.task_id,
      'admin',
      `${currentTypeName.value}-${currentMethodName.value}`
    );
    ElMessage.success('链路已应用');
    step.value = 2;
  } catch (e) {
    ElMessage.error('应用失败: ' + e.message);
  } finally {
    applying.value = false;
  }
};

const resetForm = () => {
  step.value = 0;
  form.procurementType = '';
  form.methodCategory = '';
  form.focusRegulations = [];
  result.value = null;
  generating.value = false;
};

const goToProcess = () => {
  router.push('/process');
};

onMounted(() => {
  loadRegulations();
});
</script>

<style scoped>
.flow-generate-page { padding: 20px; }
.page-header h2 { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; font-size: 24px; }
.page-header p { margin: 0; color: #909399; }
.step-card { border-radius: 16px; max-width: 900px; margin: 0 auto; }
h3 { margin: 0; font-size: 18px; }

.section-label { font-size: 14px; font-weight: 700; color: #303133; margin-bottom: 12px; }
.field-hint { font-size: 12px; color: #909399; margin: -8px 0 12px; }

.type-card { background: #f5f7fa; border-radius: 12px; padding: 24px 16px; text-align: center; cursor: pointer; transition: all 0.3s; border: 2px solid transparent; margin-bottom: 8px; }
.type-card:hover { background: #ecf5ff; border-color: #409eff; }
.type-card.active { background: #ecf5ff; border-color: #409eff; box-shadow: 0 4px 12px rgba(64, 158, 255, 0.3); }
.type-icon { font-size: 40px; margin-bottom: 12px; }
.type-name { font-size: 16px; font-weight: 700; color: #303133; margin-bottom: 4px; }
.type-scope { font-size: 12px; color: #909399; }

.budget-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
.budget-card { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 12px; padding: 20px; text-align: center; cursor: pointer; transition: all 0.3s; color: white; }
.budget-card:hover { transform: translateY(-3px); box-shadow: 0 8px 20px rgba(102, 126, 234, 0.4); }
.budget-card.active { outline: 3px solid white; outline-offset: -3px; transform: translateY(-3px); box-shadow: 0 8px 20px rgba(102, 126, 234, 0.5); }
.budget-amount { font-size: 18px; font-weight: 700; margin-bottom: 8px; }
.budget-name { font-size: 14px; opacity: 0.9; }

.result-header { display: flex; justify-content: space-between; align-items: center; }
.flow-name { font-size: 20px; font-weight: 700; }
.flow-summary { background: #f5f7fa; border-radius: 10px; padding: 16px; margin-bottom: 20px; font-size: 15px; color: #606266; line-height: 1.6; }
.nodes-preview h4, .conflict-section h4 { margin: 0 0 16px; font-size: 15px; }
.node-item { padding: 4px 0; }
.node-header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.node-desc { font-size: 13px; color: #606266; margin-bottom: 4px; line-height: 1.5; }
.node-meta { display: flex; gap: 16px; font-size: 12px; color: #909399; margin-bottom: 6px; }
.node-regs { display: flex; gap: 4px; flex-wrap: wrap; }
.conflict-section { margin-top: 24px; }
.success-content { text-align: center; padding: 40px; }
.success-content h3 { margin: 20px 0 8px; font-size: 24px; }
.success-content p { color: #909399; margin-bottom: 24px; }
.generating-content { text-align: center; padding: 60px 40px; }
.generating-content h3 { margin: 20px 0 8px; }
.generating-content p { color: #909399; margin-bottom: 20px; }
.gen-params { display: flex; justify-content: center; gap: 12px; }
</style>
