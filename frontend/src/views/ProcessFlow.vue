<template>
  <div class="process-page">
    <div class="page-header">
      <div class="header-left">
        <h2>
          <el-icon><Share /></el-icon>
          采购流程图
        </h2>
        <div class="type-tags" v-if="procurementTypeRef">
          <el-tag size="large" type="success" effect="dark" class="type-tag-main">
            {{ getTypeName(procurementTypeRef) }}
          </el-tag>
          <span class="type-desc">下的采购流程</span>
        </div>
        <p class="header-desc">完整采购流程可视化，点击节点查看详情</p>
      </div>
      <div class="header-actions">
        <!-- 流程分类页签 -->
        <el-tabs v-model="activeTab" @tab-change="onTabChange" class="process-tabs">
          <el-tab-pane :label="getTabLabel('open_bidding')" name="open_bidding" />
          <el-tab-pane :label="getTabLabel('invited_bidding')" name="invited_bidding" />
          <el-tab-pane :label="getTabLabel('competitive_negotiation')" name="competitive_negotiation" />
          <el-tab-pane :label="getTabLabel('inquiry')" name="inquiry" />
          <el-tab-pane :label="getTabLabel('single_source')" name="single_source" />
        </el-tabs>
        <el-button @click="resetView">
          <el-icon><RefreshLeft /></el-icon>
          重置视图
        </el-button>
        <el-button v-if="isAdmin" type="success" @click="showCreateDialog">
          <el-icon><Plus /></el-icon> 新增节点
        </el-button>
        <el-button type="primary" @click="toggleView">
          <el-icon><component :is="viewMode === 'graph' ? 'List' : viewMode === 'list' ? 'Share' : 'Grid'" /></el-icon>
          {{ viewMode === 'graph' ? '列表视图' : viewMode === 'list' ? '导图视图' : '流程视图' }}
        </el-button>
      </div>
    </div>

    <!-- 无采购类型时显示引导 -->
    <div v-if="showEmptyGuide" class="empty-guide">
      <el-icon size="64" color="#c0c4cc"><InfoFilled /></el-icon>
      <h3>请从首页选择采购类型和预算</h3>
      <p>直接访问流程图页无法展示具体链路，请先在首页选择您的采购类型和预算金额</p>
      <el-button type="primary" @click="$router.push('/')">
        前往首页选择
      </el-button>
    </div>

    <!-- 图视图 -->
    <div class="graph-view" v-if="viewMode === 'graph' && !showEmptyGuide">
      <!-- 流程进度 -->
      <div class="process-progress">
        <span class="progress-text">共 {{ processSteps.length }} 步</span>
      </div>
      <div class="graph-container" ref="graphContainer">
        <VueFlow
          :nodes="flowNodes"
          :edges="flowEdges"
          :fit-view-on-init="true"
          :min-zoom="0.3"
          :max-zoom="1.5"
          :default-viewport="{ zoom: 0.8 }"
          @node-click="onNodeClick"
          @pane-click="clearSelection"
        >
          <Background pattern-color="#ddd" :gap="20" />
          <Controls />
          <MiniMap />
          
          <template #node-default="{ data }">
            <div class="custom-node" :class="[data.type, data.role, { selected: selectedNode?.id === data.id }]">
              <div class="node-dept-badge" :class="'dept-' + data.role">{{ data.sublabel }}</div>
              <div class="step-number-badge">{{ data.stepNumber }}</div>
              <div class="node-icon">
                <el-icon><component :is="getNodeIcon(data.type)" /></el-icon>
              </div>
              <div class="node-info">
                <div class="node-name">{{ data.label }}</div>
              </div>
              <div class="node-badge" v-if="data.duration_days">
                {{ data.duration_days }}天
              </div>
            </div>
          </template>
        </VueFlow>
      </div>
    </div>

    <!-- 列表视图 -->
    <div class="list-view" v-show="viewMode === 'list'">
      <div class="steps-grid">
        <div 
          v-for="(step, index) in processSteps" 
          :key="step.id"
          class="step-card"
          :class="{ active: selectedNode?.id === step.id }"
          @click="selectStep(step)"
        >
          <div class="step-header">
            <div class="step-number" :style="{ background: getStepGradient(index) }">
              {{ index + 1 }}
            </div>
            <div class="step-connector" v-if="index < processSteps.length - 1">
              <div class="connector-line"></div>
            </div>
          </div>
          <div class="step-body">
            <el-tag :type="getTypeTag(step.type)" size="small">{{ getTypeLabel(step.type) }}</el-tag>
            <h4>{{ step.name }}</h4>
            <p>{{ step.description?.substring(0, 60) }}...</p>
            <div class="step-meta">
              <span><el-icon><OfficeBuilding /></el-icon> {{ step.owner_dept }}</span>
              <span><el-icon><Timer /></el-icon> {{ step.duration_days }}天</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 思维导图视图 -->
    <div class="mindmap-view" v-show="viewMode === 'mindmap' && !showEmptyGuide">
      <div class="mindmap-container">
        <div class="mindmap-track">
          <template v-for="(step, index) in processSteps" :key="step.id">
            <div 
              class="mindmap-card"
              :class="['role-' + getDeptRole(step.owner_dept), { active: selectedNode?.id === step.id }]"
            >
              <div class="card-header" @click="toggleNodeDetail(step)">
                <div class="card-step-num">{{ index + 1 }}</div>
                <div class="card-dept" :class="'dept-bg-' + getDeptRole(step.owner_dept)">
                  {{ step.owner_dept }}
                </div>
              </div>
              <div class="card-title" @click.stop="toggleNodeDetail(step)">{{ step.name }}</div>
              <!-- 节点详情面板 -->
                <div class="node-detail-panel" v-if="expandedNodeId === step.id" :class="{ 'panel-left': index === 0, 'panel-right': index === processSteps.length - 1 }">
                  <template v-if="editingNodeId === step.id">
                    <!-- 编辑模式 -->
                    <div class="edit-mode-header">
                      <span class="edit-title">✏️ 编辑节点详情</span>
                      <div class="edit-actions">
                        <el-button size="small" type="success" @click="saveEdit"><el-icon><Check /></el-icon> 保存</el-button>
                        <el-button size="small" @click="cancelEdit">取消</el-button>
                      </div>
                    </div>
                    
                    <div class="edit-form">
                      <div class="edit-field">
                        <label>节点名称</label>
                        <el-input v-model="editForm.name" size="small" />
                      </div>
                      <div class="edit-field">
                        <label>描述</label>
                        <el-input v-model="editForm.description" type="textarea" :rows="3" size="small" />
                      </div>
                      <div class="edit-field">
                        <label>详细描述</label>
                        <el-input v-model="editForm.detailed_description" type="textarea" :rows="4" size="small" />
                      </div>
                      <div class="edit-field">
                        <label>负责部门</label>
                        <el-input v-model="editForm.owner_dept" size="small" />
                      </div>
                      <div class="edit-field">
                        <label>具体负责人</label>
                        <el-input v-model="editForm.responsible_person" size="small" />
                      </div>
                      <div class="edit-field">
                        <label>所需时间（天）</label>
                        <el-input-number v-model="editForm.duration_days" :min="0" size="small" />
                      </div>
                      <div class="edit-field">
                        <label>所需资料（每行一个）</label>
                        <el-input v-model="editForm.required_docs" type="textarea" :rows="3" size="small" placeholder="每行一个资料名称" />
                      </div>
                      <div class="edit-field">
                        <label>所需材料清单（每行一个）</label>
                        <el-input v-model="editForm.required_materials" type="textarea" :rows="3" size="small" placeholder="每行一个材料名称" />
                      </div>
                      <div class="edit-field">
                        <label>产出文档（每行一个）</label>
                        <el-input v-model="editForm.output_documents" type="textarea" :rows="3" size="small" placeholder="每行一个文档名称" />
                      </div>
                      <div class="edit-field">
                        <label>质量标准</label>
                        <el-input v-model="editForm.quality_standards" type="textarea" :rows="3" size="small" />
                      </div>
                      <div class="edit-field">
                        <label>常见问题（每行一个）</label>
                        <el-input v-model="editForm.common_issues" type="textarea" :rows="3" size="small" placeholder="每行一个问题" />
                      </div>
                      <div class="edit-field">
                        <label>操作技巧</label>
                        <el-input v-model="editForm.tips" type="textarea" :rows="3" size="small" />
                      </div>
                      <div class="edit-field risk-field">
                        <label>⚠️ 风险提示</label>
                        <el-input v-model="editForm.risk_description" type="textarea" :rows="3" size="small" />
                      </div>
                    </div>
                  </template>
                  <template v-else>
                    <!-- 只读模式 -->
                    <div class="detail-header">
                      <span class="detail-title">{{ step.name }}</span>
                      <div class="header-btns" v-if="isAdmin">
                        <el-button size="small" @click="moveNodeUp(step)" :disabled="index === 0" title="上移">
                          <el-icon><Top /></el-icon>
                        </el-button>
                        <el-button size="small" @click="moveNodeDown(step)" :disabled="index === processSteps.length - 1" title="下移">
                          <el-icon><Bottom /></el-icon>
                        </el-button>
                        <el-button size="small" type="primary" @click="startEdit(step)" class="edit-btn">
                          <el-icon><Edit /></el-icon> 编辑
                        </el-button>
                        <el-button size="small" type="danger" @click="deleteNode(step)" class="delete-btn">
                          <el-icon><Delete /></el-icon> 删除
                        </el-button>
                      </div>
                    </div>
                    <div class="detail-info">
                      <div class="info-tag">
                        <el-tag size="small" :type="getTypeTag(step.type)">{{ getTypeLabel(step.type) }}</el-tag>
                      </div>
                      <div class="info-time">
                        <el-icon><Timer /></el-icon> {{ step.duration_days }}天
                      </div>
                      <div class="info-dept" v-if="step.owner_dept">
                        <el-icon><OfficeBuilding /></el-icon> {{ step.owner_dept }}
                      </div>
                    </div>
                    
                    <div class="detail-section" v-if="step.description && step.description.trim()">
                      <div class="detail-section-title">描述</div>
                      <p class="detail-desc">{{ step.description }}</p>
                    </div>

                    <div class="detail-section" v-if="step.detailed_description">
                      <div class="detail-section-title">详细说明</div>
                      <p class="detail-desc detailed-desc">{{ step.detailed_description }}</p>
                    </div>

                    <div class="detail-section" v-if="getDisplayList(step.required_docs).length || getDisplayList(step.required_materials).length">
                      <div class="detail-section-title">所需资料与材料</div>
                      <div class="detail-docs">
                        <div class="doc-chip" v-for="doc in getDisplayList(step.required_docs)" :key="doc">
                          <el-icon color="#67c23a"><Document /></el-icon> {{ doc }}
                        </div>
                        <div class="doc-chip material" v-for="mat in getDisplayList(step.required_materials)" :key="mat">
                          📋 {{ mat }}
                        </div>
                      </div>
                    </div>

                    <div class="detail-section" v-if="getDisplayList(step.output_documents).length">
                      <div class="detail-section-title">产出文档</div>
                      <div class="detail-docs">
                        <div class="doc-chip output" v-for="doc in getDisplayList(step.output_documents)" :key="doc">
                          📄 {{ doc }}
                        </div>
                      </div>
                    </div>

                    <div class="detail-section" v-if="step.responsible_person">
                      <div class="detail-section-title">负责人</div>
                      <p class="detail-desc">{{ step.responsible_person }}</p>
                    </div>

                    <div class="detail-section" v-if="step.quality_standards">
                      <div class="detail-section-title">质量标准</div>
                      <p class="detail-desc quality-desc">{{ step.quality_standards }}</p>
                    </div>

                    <div class="detail-section" v-if="getDisplayList(step.common_issues).length">
                      <div class="detail-section-title">常见问题</div>
                      <div class="issues-list">
                        <div class="issue-item" v-for="(issue, idx) in getDisplayList(step.common_issues)" :key="idx">
                          {{ idx + 1 }}. {{ issue }}
                        </div>
                      </div>
                    </div>

                    <div class="detail-section" v-if="step.tips">
                      <div class="detail-section-title">操作技巧</div>
                      <p class="detail-desc tips-desc">{{ step.tips }}</p>
                    </div>

                    <div class="detail-section" v-if="getRiskTips(step) && getRiskTips(step).length">
                      <div class="detail-section-title risk-title">
                        <el-icon color="#e6a23c"><Warning /></el-icon> 风险提示
                        <span class="risk-badge" :class="{ fromNode: step.risk_description }">
                          {{ step.risk_description ? '节点预设' : '知识库推荐' }}
                        </span>
                      </div>
                      <div class="risk-list">
                        <div class="risk-item" v-for="(risk, idx) in getRiskTips(step)" :key="idx">
                          <div class="risk-content">{{ risk.content || risk }}</div>
                          <div class="risk-source" v-if="risk.source">来源：{{ risk.source }}</div>
                        </div>
                      </div>
                    </div>
                  </template>

                  <div class="detail-section">
                    <el-progress 
                      :percentage="Math.round(((processSteps.findIndex(s => s.id === step.id) + 1) / processSteps.length) * 100)" 
                      :stroke-width="6"
                      :show-text="false"
                    />
                    <div class="detail-progress-text">
                      第 {{ processSteps.findIndex(s => s.id === step.id) + 1 }} 步，共 {{ processSteps.length }} 步
                    </div>
                  </div>
                </div>
            </div>
            <!-- 步骤间箭头 -->
            <div class="step-arrow" v-if="index < processSteps.length - 1">
              <el-icon><ArrowRight /></el-icon>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- 新增节点对话框 -->
    <el-dialog v-model="createDialogVisible" title="新增流程节点" width="700px">
      <el-form :model="createForm" label-width="120px" label-position="left">
        <el-form-item label="节点名称" required>
          <el-input v-model="createForm.name" placeholder="请输入节点名称" />
        </el-form-item>
        <el-form-item label="节点类型">
          <el-select v-model="createForm.type" style="width: 100%">
            <el-option label="步骤" value="step" />
            <el-option label="开始" value="start" />
            <el-option label="决策" value="decision" />
            <el-option label="结束" value="end" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="createForm.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="详细描述">
          <el-input v-model="createForm.detailed_description" type="textarea" :rows="4" />
        </el-form-item>
        <el-form-item label="负责部门">
          <el-input v-model="createForm.owner_dept" placeholder="如：采购部/需求部门" />
        </el-form-item>
        <el-form-item label="负责人">
          <el-input v-model="createForm.responsible_person" />
        </el-form-item>
        <el-form-item label="所需时间（天）">
          <el-input-number v-model="createForm.duration_days" :min="0" />
        </el-form-item>
        <el-form-item label="排序号">
          <el-input-number v-model="createForm.sort_order" :min="0" />
        </el-form-item>
        <el-form-item label="所需资料（每行一个）">
          <el-input v-model="createForm.required_docs_text" type="textarea" :rows="3" placeholder="每行一个资料名称" />
        </el-form-item>
        <el-form-item label="所需材料（每行一个）">
          <el-input v-model="createForm.required_materials_text" type="textarea" :rows="3" placeholder="每行一个材料名称" />
        </el-form-item>
        <el-form-item label="产出文档（每行一个）">
          <el-input v-model="createForm.output_documents_text" type="textarea" :rows="3" placeholder="每行一个文档名称" />
        </el-form-item>
        <el-form-item label="质量标准">
          <el-input v-model="createForm.quality_standards" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="常见问题（每行一个）">
          <el-input v-model="createForm.common_issues_text" type="textarea" :rows="3" placeholder="每行一个问题" />
        </el-form-item>
        <el-form-item label="操作技巧">
          <el-input v-model="createForm.tips" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="⚠️ 风险提示">
          <el-input v-model="createForm.risk_description" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="createNode">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { VueFlow } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MiniMap } from '@vue-flow/minimap';
import { SmoothStepEdge } from '@vue-flow/core';
import { 
  Share, RefreshLeft, List, Close, InfoFilled, Document, 
  Folder, Right, CircleCheck, ArrowRight, TrendCharts,
  OfficeBuilding, Timer, Flag, Checked, DataLine, Grid, Warning, Edit, Check,
  Plus, Top, Bottom, Delete
} from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import api from '../api';

const graphContainer = ref(null);
const viewMode = ref('mindmap');
const processSteps = ref([]);
const selectedNode = ref(null);
const expandedNodeId = ref(null);
const riskTipsMap = ref({});
const activeTab = ref('open_tender');
const route = useRoute();
const router = useRouter();
const procurementTypeRef = ref('');

// 管理员状态
const isAdmin = ref(false);
const editingNodeId = ref(null);
const editForm = ref({});

// 新增节点对话框
const createDialogVisible = ref(false);
const createForm = ref({
  name: '',
  type: 'step',
  description: '',
  detailed_description: '',
  owner_dept: '',
  responsible_person: '',
  duration_days: 0,
  sort_order: 0,
  required_docs_text: '',
  required_materials_text: '',
  output_documents_text: '',
  quality_standards: '',
  common_issues_text: '',
  tips: '',
  risk_description: ''
});

const extractDisplayText = (item) => {
  if (item === null || item === undefined) return '';
  if (typeof item === 'string' || typeof item === 'number') {
    return String(item).trim();
  }
  if (typeof item !== 'object') {
    return String(item).trim();
  }

  const directKeys = [
    'name', 'title', 'text', 'content', 'label', 'value',
    'document', 'document_name', 'docName', 'issue', 'question', 'description',
    '名称', '标题', '内容', '文档', '文件', '文件名称', '文档名称', '问题', '说明', '描述'
  ];

  for (const key of directKeys) {
    const value = item[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }

  const question = typeof item.question === 'string' ? item.question.trim() : '';
  const answer = typeof item.answer === 'string' ? item.answer.trim() : '';
  const cnQuestion = typeof item['问题'] === 'string' ? item['问题'].trim() : '';
  const cnAnswer = typeof item['答案'] === 'string' ? item['答案'].trim() : '';
  const displayQuestion = question || cnQuestion;
  const displayAnswer = answer || cnAnswer;
  if (displayQuestion && displayAnswer) return `${displayQuestion}：${displayAnswer}`;
  if (displayQuestion) return displayQuestion;
  if (displayAnswer) return displayAnswer;

  return '';
};

const normalizeDisplayList = (value) => {
  if (value === null || value === undefined) return [];

  if (Array.isArray(value)) {
    return value
      .flatMap(item => Array.isArray(item) ? normalizeDisplayList(item) : [extractDisplayText(item)])
      .map(item => item.trim())
      .filter(Boolean);
  }

  if (typeof value === 'string') {
    const raw = value.trim();
    if (!raw) return [];
    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        return normalizeDisplayList(JSON.parse(raw));
      } catch {
        // Fall through to plain text splitting.
      }
    }
    return raw.split(/\r?\n|[；;]/).map(item => item.trim()).filter(Boolean);
  }

  const text = extractDisplayText(value);
  return text ? [text] : [];
};

const getDisplayList = (value) => normalizeDisplayList(value);
const toTextareaValue = (value) => normalizeDisplayList(value).join('\n');

onMounted(() => {
  try {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const parsed = JSON.parse(userStr);
      isAdmin.value = parsed?.role === 'admin';
    }
  } catch (e) {
    isAdmin.value = false;
  }
});

// 编辑模式
const startEdit = (step) => {
  editingNodeId.value = step.id;
  editForm.value = {
    name: step.name || '',
    description: step.description || '',
    required_docs: toTextareaValue(step.required_docs),
    risk_description: step.risk_description || '',
    detailed_description: step.detailed_description || '',
    required_materials: toTextareaValue(step.required_materials),
    responsible_person: step.responsible_person || '',
    output_documents: toTextareaValue(step.output_documents),
    quality_standards: step.quality_standards || '',
    common_issues: toTextareaValue(step.common_issues),
    tips: step.tips || '',
    duration_days: step.duration_days || 0,
    owner_dept: step.owner_dept || ''
  };
};

const cancelEdit = () => {
  editingNodeId.value = null;
  editForm.value = {};
};

const saveEdit = async () => {
  if (!editingNodeId.value) return;
  try {
    const updates = { ...editForm.value };
    
    const parseTextArea = (val) => {
      if (typeof val === 'string') {
        return val.split('\n').map(s => s.trim()).filter(Boolean);
      }
      return Array.isArray(val) ? val : [];
    };
    
    updates.required_docs = parseTextArea(updates.required_docs);
    updates.required_materials = parseTextArea(updates.required_materials);
    updates.output_documents = parseTextArea(updates.output_documents);
    updates.common_issues = parseTextArea(updates.common_issues);
    
    const res = await api.updateNodeDetails(editingNodeId.value, updates);
    if (res.data.success) {
      ElMessage.success('保存成功');
      editingNodeId.value = null;
      editForm.value = {};
      await loadProcessSteps();
    } else {
      ElMessage.error(res.data.error || '保存失败');
    }
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '保存失败');
  }
};

const showCreateDialog = () => {
  createForm.value = {
    name: '',
    type: 'step',
    description: '',
    detailed_description: '',
    owner_dept: '',
    responsible_person: '',
    duration_days: 0,
    sort_order: processSteps.value.length,
    required_docs_text: '',
    required_materials_text: '',
    output_documents_text: '',
    quality_standards: '',
    common_issues_text: '',
    tips: '',
    risk_description: ''
  };
  createDialogVisible.value = true;
};

const createNode = async () => {
  if (!createForm.value.name) {
    ElMessage.warning('请输入节点名称');
    return;
  }
  try {
    const parseTextArea = (val) => {
      if (typeof val === 'string') {
        return val.split('\n').map(s => s.trim()).filter(Boolean);
      }
      return Array.isArray(val) ? val : [];
    };

    const nodeData = {
      name: createForm.value.name,
      type: createForm.value.type,
      description: createForm.value.description,
      detailed_description: createForm.value.detailed_description,
      owner_dept: createForm.value.owner_dept,
      responsible_person: createForm.value.responsible_person,
      duration_days: createForm.value.duration_days,
      sort_order: createForm.value.sort_order,
      category: `method-${activeTab.value}`,
      risk_description: createForm.value.risk_description,
      required_docs: parseTextArea(createForm.value.required_docs_text),
      required_materials: parseTextArea(createForm.value.required_materials_text),
      output_documents: parseTextArea(createForm.value.output_documents_text),
      quality_standards: createForm.value.quality_standards,
      common_issues: parseTextArea(createForm.value.common_issues_text),
      tips: createForm.value.tips
    };

    const res = await api.createProcess(nodeData);
    if (res.data.success) {
      ElMessage.success('节点创建成功');
      createDialogVisible.value = false;
      await loadProcessSteps();
    } else {
      ElMessage.error(res.data.error || '创建失败');
    }
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '创建失败');
  }
};

const deleteNode = async (step) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除节点"${step.name}"吗？此操作将同时删除与该节点相关的所有关联关系，且不可恢复。`,
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning'
      }
    );

    const res = await api.deleteNode(step.id);
    if (res.data.success) {
      ElMessage.success('节点删除成功');
      if (expandedNodeId.value === step.id) {
        expandedNodeId.value = null;
      }
      await loadProcessSteps();
    } else {
      ElMessage.error(res.data.error || '删除失败');
    }
  } catch (e) {
    if (e !== 'cancel') {
      ElMessage.error(e.response?.data?.error || '删除失败');
    }
  }
};

const moveNodeUp = async (step) => {
  const index = processSteps.value.findIndex(s => s.id === step.id);
  if (index <= 0) return;

  const prevStep = processSteps.value[index - 1];
  const tempSort = step.sort_order;

  try {
    await api.updateProcess(step.id, { ...step, sort_order: prevStep.sort_order });
    await api.updateProcess(prevStep.id, { ...prevStep, sort_order: tempSort });
    ElMessage.success('节点已上移');
    await loadProcessSteps();
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '移动失败');
  }
};

const moveNodeDown = async (step) => {
  const index = processSteps.value.findIndex(s => s.id === step.id);
  if (index >= processSteps.value.length - 1) return;

  const nextStep = processSteps.value[index + 1];
  const tempSort = step.sort_order;

  try {
    await api.updateProcess(step.id, { ...step, sort_order: nextStep.sort_order });
    await api.updateProcess(nextStep.id, { ...nextStep, sort_order: tempSort });
    ElMessage.success('节点已下移');
    await loadProcessSteps();
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '移动失败');
  }
};

const loadProcessSteps = async () => {
  try {
    const res = await api.getProcesses();
    if (res.data.success) {
      const allNodes = res.data.data;
      const currentType = procurementTypeRef.value;
      const categoryFilter = `method-${activeTab.value}`;
      let filtered = allNodes.filter(n => n.category === categoryFilter);

      if (currentType) {
        filtered = filtered.filter(n => {
          const types = n.applicable_types || '';
          return types.includes(currentType) || types === '';
        });
      }

      processSteps.value = filtered.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    }
  } catch (e) {
    ElMessage.error('加载流程数据失败，请稍后重试');
  }
};

// 角色层级（影响Y轴排列顺序）
const roleOrder = { leader: 0, purchasing: 1, supplier: 2, finance: 3, demand: 4 };

// 从 owner_dept 中解析出所有部门（如 "采购部/财政部门" → ["采购部", "财政部门"]）
const parseDepts = (deptStr) => {
  if (!deptStr) return ['未知部门'];
  return deptStr.split('/').map(d => d.trim()).filter(Boolean);
};

// 获取部门对应的角色
const getDeptRole = (dept) => {
  if (dept.includes('领导')) return 'leader';
  if (dept.includes('采购管理') || dept.includes('采购部门') || dept.includes('采购部')) return 'purchasing';
  if (dept.includes('供应商')) return 'supplier';
  if (dept.includes('财务') || dept.includes('审计') || dept.includes('法务')) return 'finance';
  if (dept.includes('信息化') || dept.includes('库管') || dept.includes('需求部门') || dept.includes('业务部门')) return 'demand';
  return 'demand';
};

// 生成流程图节点（思维导图式布局：从左到右，层级分明）
const flowNodes = computed({
  get() {
    const nodes = [];
    const STEP_X_GAP = 320;
    const NODE_Y_GAP = 120;
    const STEP_X_START = 120;
    const CENTER_Y = 300;

    processSteps.value.forEach((step, stepIndex) => {
      const depts = parseDepts(step.owner_dept);
      const x = STEP_X_START + stepIndex * STEP_X_GAP;
      const totalHeight = (depts.length - 1) * NODE_Y_GAP;
      const startY = CENTER_Y - totalHeight / 2;

      depts.forEach((dept, deptIdx) => {
        const role = getDeptRole(dept);
        const y = startY + deptIdx * NODE_Y_GAP;
        nodes.push({
          id: `${step.id}_${deptIdx}`,
          label: step.name,
          sublabel: dept,
          type: 'default',
          position: { x, y },
          data: { 
            ...step, 
            role, 
            sublabel: dept, 
            stepIndex, 
            deptIndex: deptIdx, 
            totalDepts: depts.length,
            stepNumber: stepIndex + 1
          }
        });
      });
    });
    return nodes;
  },
  set() {}
});

// 生成连线（思维导图风格：步骤间主线连接，步骤内虚线连接）
const flowEdges = computed(() => {
  const edges = [];
  const sorted = [...processSteps.value].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    const currDepts = parseDepts(curr.owner_dept);
    const nextDepts = parseDepts(next.owner_dept);

    // 同一步骤内的部门节点之间用虚线连接（垂直方向）
    for (let d = 0; d < currDepts.length - 1; d++) {
      const srcId = `${curr.id}_${d}`;
      const tgtId = `${curr.id}_${d + 1}`;
      edges.push({
        id: `e-inner-${srcId}-${tgtId}`,
        source: srcId,
        target: tgtId,
        type: 'step',
        style: { 
          stroke: '#c0c4cc', 
          strokeWidth: 1,
          strokeDasharray: '4,4'
        }
      });
    }

    // 步骤之间：从当前步骤的中间节点连到下一步骤的中间节点（主干线）
    const currMidIdx = Math.floor(currDepts.length / 2);
    const nextMidIdx = Math.floor(nextDepts.length / 2);
    const srcId = `${curr.id}_${currMidIdx}`;
    const tgtId = `${next.id}_${nextMidIdx}`;
    edges.push({
      id: `e-main-${srcId}-${tgtId}`,
      source: srcId,
      target: tgtId,
      type: 'step',
      style: { 
        stroke: '#667eea', 
        strokeWidth: 3
      }
    });
  }
  return edges;
});



const getNodeIcon = (type) => {
  const icons = { start: 'Checked', step: 'DataLine', decision: 'Clock', end: 'Flag' };
  return icons[type] || 'DataLine';
};

// 计算边的路径
const getEdgePath = (sourceNode, targetNode) => {
  if (!sourceNode || !targetNode) return '';
  const sx = sourceNode.position?.x + 100 || 0;
  const sy = sourceNode.position?.y + 30 || 0;
  const tx = targetNode.position?.x || 0;
  const ty = targetNode.position?.y + 30 || 0;
  return `M ${sx} ${sy} L ${tx} ${ty}`;
};

const getTypeTag = (type) => ({ start: 'success', step: 'primary', decision: 'warning', end: 'info' }[type] || 'info');
const getTypeLabel = (type) => ({ start: '开始', step: '步骤', decision: '决策', end: '结束' }[type] || type);

// 动态获取页签名称（根据采购类型显示不同阈值）
const getTabLabel = (category) => {
  const type = procurementTypeRef.value;
  const labels = {
    open_bidding: {
      goods: '公开招标 (≥200万)', service: '公开招标 (≥100万)', engineering: '公开招标 (≥60万)', it: '公开招标 (≥100万)', office: '公开招标 (≥20万)'
    },
    invited_bidding: {
      goods: '邀请招标 (≥200万)', service: '邀请招标 (≥100万)', engineering: '邀请招标 (≥60万)', it: '邀请招标 (≥100万)', office: '邀请招标 (≥20万)'
    },
    competitive_negotiation: {
      goods: '竞争性谈判 (100-200万)', service: '竞争性谈判 (50-100万)', engineering: '竞争性谈判 (30-60万)', it: '竞争性谈判 (50-100万)', office: '竞争性谈判 (10-20万)'
    },
    inquiry: {
      goods: '询价采购 (≤100万)', service: '询价采购 (≤50万)', engineering: '询价采购 (≤30万)', it: '询价采购 (≤50万)', office: '询价采购 (≤10万)'
    },
    single_source: {
      goods: '单一来源 (特殊)', service: '单一来源 (特殊)', engineering: '单一来源 (特殊)', it: '单一来源 (特殊)', office: '单一来源 (特殊)'
    }
  };
  
  if (type && labels[category] && labels[category][type]) {
    return labels[category][type];
  }
  const defaultLabels = {
    open_bidding: '公开招标',
    invited_bidding: '邀请招标',
    competitive_negotiation: '竞争性谈判',
    inquiry: '询价',
    single_source: '单一来源'
  };
  return defaultLabels[category] || category;
};

const getTypeName = (typeId) => {
  const types = { goods: '物资采购', service: '服务采购', engineering: '工程采购', it: 'IT采购', office: '办公采购' };
  return types[typeId] || '';
};

const getStepGradient = (index) => {
  const gradients = [
    'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
    'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
    'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
    'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
    'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)',
    'linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%)',
    'linear-gradient(135deg, #a1c4fd 0%, #c2e9fb 100%)',
    'linear-gradient(135deg, #d299c2 0%, #fef9d7 100%)',
    'linear-gradient(135deg, #89f7fe 0%, #66a6ff 100%)',
    'linear-gradient(135deg, #fddb92 0%, #d1fdff 100%)',
    'linear-gradient(135deg, #9890e3 0%, #b1f4cf 100%)'
  ];
  return gradients[index % gradients.length];
};

const getProgress = (node) => {
  const index = processSteps.value.findIndex(n => n.id === node.id);
  return Math.round(((index + 1) / processSteps.value.length) * 100);
};

const getProgressColor = (node) => {
  const index = processSteps.value.findIndex(n => n.id === node.id);
  if (index < 3) return '#f56c6c';
  if (index < 7) return '#e6a23c';
  return '#67c23a';
};

const getStepIndex = (node) => processSteps.value.findIndex(n => n.id === node.id);

const getNextStepIndex = (next) => {
  const nextId = next.id || next;
  const idx = processSteps.value.findIndex(n => n.id === nextId);
  return idx >= 0 ? idx + 1 : '?';
};

// 获取节点风险提示（优先使用节点自带的风险字段，否则使用缓存的知识库搜索结果）
const getRiskTips = (step) => {
  // 优先使用节点自带的风险提示（三层筛选：采购类型 → 采购方式 → 节点 = 唯一风险）
  if (step.risk_description) {
    if (typeof step.risk_description === 'string') {
      return [{ content: step.risk_description, source: '节点预设' }];
    }
    if (Array.isArray(step.risk_description)) {
      return step.risk_description.map(risk => ({
        content: typeof risk === 'string' ? risk : risk.content || '',
        source: risk.source || '节点预设'
      }));
    }
  }
  
  // fallback：使用缓存的知识库搜索结果
  return riskTipsMap.value[step.id] || [];
};

const presetRiskTips = (step) => {
  const typeLabel = getTypeName(procurementTypeRef.value) || '';
  const methodLabel = getTabLabel(activeTab.value) || '';
  const nodeName = step.name || '';
  const tips = [];
  
  if (step.type === 'start') {
    tips.push(`请确认${typeLabel}的采购需求已充分论证，预算来源明确。`);
    tips.push(`注意核实采购必要性，避免重复采购或超标采购。`);
  } else if (step.type === 'decision') {
    tips.push(`${nodeName}环节需严格按审批权限执行，确保合规性。`);
    tips.push(`如遇特殊情况，及时向上级主管部门请示。`);
  } else {
    tips.push(`${typeLabel}${methodLabel}的${nodeName}环节，请严格按照相关法规执行。`);
    tips.push(`注意保存各环节文档，确保流程可追溯。`);
  }
  
  return tips.map(t => ({ content: t, source: '系统预设' }));
};

const toggleNodeDetail = (step) => {
  const willExpand = expandedNodeId.value !== step.id;
  expandedNodeId.value = willExpand ? step.id : null;
  selectedNode.value = step;
  
  // 如果节点没有自带的风险提示，使用系统预设
  if (willExpand && !step.risk_description && !riskTipsMap.value[step.id]) {
    riskTipsMap.value[step.id] = presetRiskTips(step);
  }
};

const toggleView = () => { 
  const modes = ['graph', 'list', 'mindmap'];
  const idx = modes.indexOf(viewMode.value);
  viewMode.value = modes[(idx + 1) % modes.length];
};
const resetView = () => { selectedNode.value = null; };
const clearSelection = () => { selectedNode.value = null; };

const onNodeClick = (event) => {
  selectedNode.value = event.node.data;
};

const selectStep = (step) => {
  selectedNode.value = step;
};

const navigateToNode = (nodeId) => {
  const node = processSteps.value.find(n => n.id === nodeId);
  if (node) selectedNode.value = node;
};

const onTabChange = async (tabName) => {
  activeTab.value = tabName;
  // 同步URL参数，支持分享链接和书签
  router.replace({ query: { category: tabName, type: procurementTypeRef.value || route.query.type } });
  try {
    const res = await api.getProcesses();
    if (res.data.success) {
      const allNodes = res.data.data;
      const currentType = procurementTypeRef.value;

      // 按采购方式(tabName)和采购类型(currentType)过滤
      // category 格式是 "method-open_tender" 等
      const categoryFilter = `method-${tabName}`;
      let filtered = allNodes.filter(n => n.category === categoryFilter);

      if (currentType) {
        filtered = filtered.filter(n => {
          const types = n.applicable_types || '';
          return types.includes(currentType) || types === '';
        });
      }

      processSteps.value = filtered.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    }
  } catch (error) {
    ElMessage.error('获取流程数据失败，请稍后重试');
  }
};

onMounted(async () => {
  // 读取URL参数
  const category = route.query.category;
  const type = route.query.type;

  if (category) {
    activeTab.value = category;
  }
  if (type) {
    procurementTypeRef.value = type;
  }

  try {
    const res = await api.getProcesses();
    if (res.data.success) {
      await onTabChange(activeTab.value);
      // 默认展开第一个节点详情
      if (processSteps.value.length > 0) {
        expandedNodeId.value = processSteps.value[0].id;
      }
    }
  } catch (error) {
    ElMessage.error('获取流程数据失败，请稍后重试');
  }
});

// 标记：无采购类型时显示空状态引导
const showEmptyGuide = computed(() => {
  return processSteps.value.length === 0;
});
</script>

<style scoped>
.process-page {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 100px);
  height: auto;
  min-width: 0;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  flex-shrink: 0;
  padding: 20px;
  background: white;
  border-radius: 16px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
}

.header-left h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: #303133;
}

.header-desc {
  font-size: 14px;
  color: #909399;
  margin: 5px 0 0;
}

.header-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.process-tabs {
  margin-right: 10px;
}

.process-tabs :deep(.el-tabs__header) {
  margin: 0 0 16px 0;
  border-bottom: none;
}

.process-tabs :deep(.el-tabs__nav-wrap) {
  display: inline-flex;
  background: #f9fafb;
  border-radius: 8px;
  padding: 4px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              inset 0 1px 2px rgba(0, 0, 0, 0.04);
}

.process-tabs :deep(.el-tabs__nav-wrap::after) {
  display: none;
}

.process-tabs :deep(.el-tabs__nav) {
  display: inline-flex;
  float: none;
}

.process-tabs :deep(.el-tabs__item) {
  font-size: 14px;
  padding: 0 16px;
  height: 32px;
  line-height: 32px;
  color: #6b7280;
  font-weight: 500;
  letter-spacing: -0.01em;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  border-radius: 6px;
  background: transparent;
}

.process-tabs :deep(.el-tabs__item:hover) {
  color: #1f2937;
  background: rgba(255, 255, 255, 0.6);
}

.process-tabs :deep(.el-tabs__item.is-active) {
  color: #1f2937;
  font-weight: 600;
  font-size: 14px;
  background: #ffffff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 1px 3px rgba(0, 0, 0, 0.08),
              0px 2px 6px rgba(0, 0, 0, 0.04);
}

.process-tabs :deep(.el-tabs__active-bar) {
  display: none;
}

.type-tags {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
}

.type-tag-main {
  font-size: 16px;
  font-weight: 700;
  padding: 8px 16px;
}

.type-desc {
  font-size: 14px;
  color: #606266;
}

.graph-view {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 640px;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
  background: linear-gradient(135deg, #f5f7fa 0%, #e4e8f0 100%);
  border: 1px solid #ebeef5;
  min-width: 0;
}

.graph-container {
  flex: 1 1 580px;
  width: 100%;
  min-height: 580px;
  height: calc(100vh - 260px);
  position: relative;
  background: 
    radial-gradient(circle at 20% 80%, rgba(102, 126, 234, 0.05) 0%, transparent 50%),
    radial-gradient(circle at 80% 20%, rgba(118, 75, 162, 0.05) 0%, transparent 50%),
    linear-gradient(135deg, #f8f9fc 0%, #eef1f6 100%);
}

.graph-container :deep(.vue-flow) {
  width: 100%;
  height: 100%;
  min-height: 580px;
}

.role-legend {
  display: none;
}

.process-progress {
  display: flex;
  justify-content: center;
  padding: 12px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
}

.progress-text {
  font-size: 14px;
  font-weight: 600;
}

.legend-item {
  width: 12px;
  height: 12px;
  border-radius: 50%;
}

.legend-dot.leader { background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); }
.legend-dot.purchasing { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
.legend-dot.demand { background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); }

:deep(.vue-flow__node) {
  width: 240px;
}

:deep(.vue-flow__node.selected) {
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.5);
}

.custom-node {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  background: #ffffff;
  border-radius: 10px;
  box-shadow: 0 0px 0px 1px rgba(0, 0, 0, 0.08), 
              0px 1px 3px rgba(0, 0, 0, 0.08),
              0px 2px 6px rgba(0, 0, 0, 0.04);
  border-left: 4px solid #667eea;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  cursor: pointer;
  width: 100%;
  min-height: 60px;
  overflow: visible;
  box-sizing: border-box;
}

.custom-node:hover {
  transform: translateY(-2px);
  box-shadow: 0 0px 0px 1px rgba(102, 126, 234, 0.3),
              0px 4px 12px rgba(0, 0, 0, 0.1),
              0px 6px 18px rgba(102, 126, 234, 0.08);
  border-left-color: #764ba2;
}

.custom-node.selected {
  border-left-color: #667eea;
  box-shadow: 0 0 0 2px rgba(102, 126, 234, 0.4),
              0px 2px 4px rgba(102, 126, 234, 0.15),
              0px 4px 8px rgba(0, 0, 0, 0.08);
}

.custom-node.start { border-left: 4px solid #10b981; }
.custom-node.step { border-left: 4px solid #667eea; }
.custom-node.decision { border-left: 4px solid #f59e0b; }
.custom-node.end { border-left: 4px solid #6b7280; }

.node-icon {
  width: 40px;
  height: 40px;
  min-width: 40px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 20px;
  overflow: hidden;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

.custom-node.start .node-icon { background: linear-gradient(135deg, #10b981 0%, #059669 100%); }
.custom-node.step .node-icon { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
.custom-node.decision .node-icon { background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); }
.custom-node.end .node-icon { background: linear-gradient(135deg, #6b7280 0%, #4b5563 100%); }

.node-info { flex: 1; min-width: 0; }

.node-name {
  font-size: 15px;
  font-weight: 600;
  color: #1f2937;
  line-height: 1.4;
  letter-spacing: -0.025em;
  word-wrap: break-word;
  overflow-wrap: break-word;
}

/* 部门徽章 */
.node-dept-badge {
  position: absolute;
  top: -1px;
  left: 0;
  right: 0;
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 600;
  color: #fff;
  text-align: center;
  border-radius: 6px 6px 0 0;
  letter-spacing: 0.5px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

.custom-node { position: relative; padding-top: 26px; }

.node-badge {
  background: #f5f7fa;
  padding: 4px 10px;
  border-radius: 4px;
  font-size: 12px;
  color: #606266;
  font-weight: 500;
  white-space: nowrap;
}

.step-number-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 4px rgba(102, 126, 234, 0.3);
}

/* 列表视图 */
.list-view {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 20px;
  min-height: 520px;
  min-width: 0;
}

.steps-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 20px;
}

.step-card {
  background: white;
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 2px 8px rgba(0, 0, 0, 0.06),
              0px 4px 16px rgba(0, 0, 0, 0.03);
}

.step-card:hover,
.step-card.active {
  transform: translateY(-5px);
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.2),
              0px 8px 24px rgba(0, 0, 0, 0.1),
              0px 12px 36px rgba(102, 126, 234, 0.06);
}

.step-header {
  position: relative;
  padding: 20px;
  display: flex;
  align-items: center;
  gap: 15px;
}

.step-number {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 20px;
  font-weight: 700;
}

.step-connector {
  flex: 1;
  padding-left: 20px;
}

.connector-line {
  height: 3px;
  background: linear-gradient(90deg, var(--line-color, #667eea), transparent);
  border-radius: 2px;
}

.step-body {
  padding: 0 20px 20px;
}

.step-body h4 {
  margin: 12px 0 8px;
  font-size: 16px;
  color: #303133;
}

.step-body p {
  font-size: 13px;
  color: #909399;
  margin-bottom: 12px;
}

.step-meta {
  display: flex;
  gap: 15px;
  font-size: 12px;
  color: #909399;
}

.step-meta span {
  display: flex;
  align-items: center;
  gap: 4px;
}

/* 侧边栏 - 右侧常驻 */
.detail-sidebar {
  position: fixed;
  right: 20px;
  top: 220px;
  width: 340px;
  max-height: calc(100vh - 220px);
  background: white;
  box-shadow: 0 8px 40px rgba(0, 0, 0, 0.12);
  z-index: 50;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  overflow: hidden;
}

.sidebar-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid #ebeef5;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

.sidebar-header h3 {
  margin: 0;
  font-size: 16px;
  color: white;
}

.sidebar-content {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px;
  max-height: calc(100vh - 320px);
}

.info-section {
  margin-bottom: 24px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  margin-bottom: 12px;
}

.info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.info-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.info-item .label {
  font-size: 12px;
  color: #909399;
}

.info-item .value {
  font-size: 14px;
  color: #303133;
}

.info-item .value.highlight {
  font-size: 18px;
  font-weight: 700;
  color: #667eea;
}

.description {
  font-size: 14px;
  color: #606266;
  line-height: 1.8;
  background: #f5f7fa;
  padding: 15px;
  border-radius: 8px;
}

.docs-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.doc-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 15px;
  background: #f0f9eb;
  border-radius: 8px;
  font-size: 14px;
  color: #303133;
}

.next-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.next-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 15px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-radius: 8px;
  color: white;
  cursor: pointer;
  transition: all 0.3s;
}

.next-item:hover {
  transform: translateX(5px);
}

.next-condition {
  font-size: 12px;
  opacity: 0.8;
}

.progress-text {
  text-align: center;
  font-size: 12px;
  color: #909399;
  margin-top: 10px;
}

/* 动画 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* 动画 */
.slide-right-enter-active,
.slide-right-leave-active {
  transition: all 0.3s ease;
}

.slide-right-enter-from,
.slide-right-leave-to {
  transform: translateX(100%);
}

@media (max-width: 768px) {}

/* 脉冲流动动画 */
.pulse-edge {
  stroke: #667eea;
  stroke-width: 3;
}

.pulse-edge .vue-flow__edge-path {
  stroke: #667eea;
  stroke-width: 3;
  stroke-linecap: round;
}

@keyframes pulse-flow {
  0% { stroke-opacity: 1; }
  50% { stroke-opacity: 0.4; }
  100% { stroke-opacity: 1; }
}

.pulse-edge.animated path,
.pulse-edge.animated .vue-flow__edge-path {
  animation: pulse-flow 2s ease-in-out infinite;
}

@media (max-width: 768px) {
  .detail-sidebar {
    width: 100%;
    right: 0;
    top: auto;
    bottom: 0;
    height: 60vh;
    border-radius: 20px 20px 0 0;
  }
  
  .slide-right-enter-from,
  .slide-right-leave-to {
    transform: translateY(100%);
  }
}

/* 思维导图视图 */
.mindmap-view {
  flex: 1 1 auto;
  display: flex;
  overflow: hidden;
  min-height: 620px;
  min-width: 0;
}

.mindmap-container {
  flex: 1 1 620px;
  min-height: 620px;
  height: calc(100vh - 240px);
  overflow-x: auto;
  overflow-y: auto;
  padding: 40px 60px;
  background: linear-gradient(135deg, #f8f9fc 0%, #eef1f6 100%);
}

.mindmap-track {
  display: flex;
  gap: 0;
  align-items: center;
  min-width: max-content;
}

.mindmap-card {
  position: relative;
  width: 180px;
  min-height: 90px;
  background: white;
  border-radius: 12px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 2px 8px rgba(0, 0, 0, 0.06),
              0px 4px 16px rgba(0, 0, 0, 0.03);
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  border-top: 3px solid transparent;
  margin-right: 50px;
  overflow: visible;
}

.mindmap-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.2),
              0px 4px 12px rgba(0, 0, 0, 0.08),
              0px 8px 24px rgba(102, 126, 234, 0.06);
}

.mindmap-card.active {
  border-top-color: #667eea;
  box-shadow: 0 0 0 2px rgba(102, 126, 234, 0.3),
              0px 2px 6px rgba(102, 126, 234, 0.1);
}

.mindmap-card.role-leader { border-top: 3px solid #f5576c; }
.mindmap-card.role-purchasing { border-top: 3px solid #667eea; }
.mindmap-card.role-supplier { border-top: 3px solid #10b981; }
.mindmap-card.role-finance { border-top: 3px solid #f59e0b; }
.mindmap-card.role-demand { border-top: 3px solid #3b82f6; }

.card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 10px 8px;
}

.card-step-num {
  width: 22px;
  height: 22px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  font-size: 12px;
  font-weight: 700;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.card-dept {
  font-size: 10px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 3px;
  color: white;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100px;
}

.card-title {
  padding: 0 10px 12px;
  font-size: 13px;
  font-weight: 600;
  color: #303133;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.dept-bg-leader { background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); }
.dept-bg-purchasing { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
.dept-bg-supplier { background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%); }
.dept-bg-finance { background: linear-gradient(135deg, #fa709a 0%, #fee140 100%); }
.dept-bg-demand { background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); }

/* 步骤间箭头 */
.step-arrow {
  width: 24px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #c0c4cc;
  font-size: 18px;
  flex-shrink: 0;
}

/* 节点详情面板 */
.node-detail-panel {
  position: absolute;
  top: calc(100% + 12px);
  left: 50%;
  transform: translateX(-50%);
  width: min(90vw, 600px);
  max-width: 600px;
  background: white;
  border-radius: 16px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 8px 20px rgba(0, 0, 0, 0.08),
              0px 16px 40px rgba(102, 126, 234, 0.08);
  padding: 20px;
  z-index: 20;
  border: 1px solid rgba(0, 0, 0, 0.06);
  max-height: calc(100vh - 180px);
  overflow-y: auto;
  overscroll-behavior: contain;
  animation: panel-enter 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes panel-enter {
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(-8px);
  }
  to {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}

/* 第一个节点：面板从左侧开始 */
.node-detail-panel.panel-left {
  left: 0;
  transform: none;
  animation: panel-enter-left 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes panel-enter-left {
  from { opacity: 0; transform: translateY(-8px); }
  to { opacity: 1; transform: translateY(0); }
}

/* 最后一个节点：面板靠右对齐 */
.node-detail-panel.panel-right {
  left: auto;
  right: 0;
  transform: none;
  animation: panel-enter-right 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes panel-enter-right {
  from { opacity: 0; transform: translateY(-8px); }
  to { opacity: 1; transform: translateY(0); }
}

.node-detail-panel::before {
  content: '';
  position: absolute;
  top: -8px;
  left: 50%;
  transform: translateX(-50%) rotate(45deg);
  width: 14px;
  height: 14px;
  background: white;
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-right: none;
  border-bottom: none;
  z-index: 21;
}

.node-detail-panel.panel-left::before {
  left: 20px;
  transform: rotate(45deg);
}

.node-detail-panel.panel-right::before {
  left: auto;
  right: 20px;
  transform: rotate(45deg);
}

.detail-section {
  margin-bottom: 18px;
}

.detail-section:last-child {
  margin-bottom: 0;
}

.detail-header {
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 2px solid #f0f2f5;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.header-btns {
  display: flex;
  gap: 6px;
  align-items: center;
}

.delete-btn {
  display: flex;
  align-items: center;
  gap: 4px;
}

.edit-btn {
  display: flex;
  align-items: center;
  gap: 4px;
}

/* 编辑模式 */
.edit-mode-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 2px solid #f0f2f5;
}

.edit-title {
  font-size: 16px;
  font-weight: 700;
  color: #303133;
}

.edit-actions {
  display: flex;
  gap: 8px;
}

.edit-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: calc(100vh - 300px);
  overflow-y: auto;
  padding-right: 8px;
}

.edit-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.edit-field label {
  font-size: 12px;
  font-weight: 600;
  color: #606266;
}

.edit-field.risk-field {
  border-top: 2px solid #f0f2f5;
  padding-top: 12px;
  margin-top: 8px;
}

.edit-field.risk-field label {
  color: #e6a23c;
}

.info-dept {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: #606266;
  background: #f0f9eb;
  padding: 4px 10px;
  border-radius: 4px;
}

.detailed-desc {
  background: #fef7e8;
  border-left-color: #e6a23c;
}

.doc-chip.material {
  background: #ecf5ff;
  border-color: #d9ecff;
}

.doc-chip.output {
  background: #f5f7fa;
  border-color: #e4e7ed;
}

.quality-desc {
  background: #fef0f5;
  border-left-color: #f56c6c;
}

.tips-desc {
  background: #f0f9eb;
  border-left-color: #67c23a;
}

.issues-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.issue-item {
  font-size: 13px;
  color: #303133;
  background: #f5f7fa;
  padding: 8px 12px;
  border-radius: 6px;
  border-left: 3px solid #409eff;
  line-height: 1.6;
}

.detail-title {
  font-size: 16px;
  font-weight: 700;
  color: #303133;
  line-height: 1.5;
}

.detail-info {
  display: flex;
  align-items: center;
  gap: 16px;
}

.info-time {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: #606266;
  font-weight: 500;
}

.detail-section-title {
  font-size: 13px;
  font-weight: 600;
  color: #909399;
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.detail-desc {
  font-size: 14px;
  color: #606266;
  line-height: 1.7;
  margin: 0;
  background: #f8f9fc;
  padding: 12px 14px;
  border-radius: 8px;
  border-left: 3px solid #667eea;
}

.detail-docs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.doc-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #303133;
  background: #f0f9eb;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #e1f3d8;
}

.detail-next {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.next-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: white;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 6px 12px;
  border-radius: 6px;
  font-weight: 500;
}

.next-num {
  width: 20px;
  height: 20px;
  background: rgba(255,255,255,0.25);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
}

.detail-progress-text {
  font-size: 12px;
  color: #909399;
  text-align: center;
  margin-top: 8px;
  font-weight: 500;
}

/* 风险提示样式 */
.risk-title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #e6a23c;
}

.risk-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  background: #f0f9eb;
  color: #67c23a;
  font-weight: 500;
}

.risk-badge.fromNode {
  background: #e6a23c;
  color: white;
}

.risk-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.risk-item {
  background: #fdf6ec;
  border-left: 4px solid #e6a23c;
  padding: 10px 12px;
  border-radius: 0 6px 6px 0;
  transition: all 0.2s ease;
}

.risk-item:hover {
  background: #faecd8;
  transform: translateX(2px);
}

.risk-content {
  font-size: 13px;
  color: #303133;
  line-height: 1.6;
}

.risk-source {
  font-size: 11px;
  color: #909399;
  margin-top: 6px;
}

.detail-value {
  font-size: 12px;
  color: #303133;
}

.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

/* 展开动画 */
.expand-enter-active,
.expand-leave-active {
  transition: all 0.3s ease;
  transform-origin: top;
}

.expand-enter-from,
.expand-leave-to {
  opacity: 0;
  transform: scaleY(0);
}
</style>
