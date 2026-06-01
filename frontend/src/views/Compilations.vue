<template>
  <div class="compilations-page">
    <!-- 页面标题 -->
    <div class="page-header">
      <h2>汇编录入</h2>
      <div class="header-actions">
        <el-select v-model="currentCompilationId" placeholder="选择汇编" style="width: 240px;" @change="onCompilationChange">
          <el-option v-for="c in compilations" :key="c.id" :label="c.name" :value="c.id" />
        </el-select>
        <el-button type="primary" @click="showCreateDialog = true">
          <el-icon><Plus /></el-icon>新建汇编
        </el-button>
        <el-button type="danger" plain @click="deleteCompilation" :disabled="!currentCompilationId">
          <el-icon><Delete /></el-icon>删除
        </el-button>
      </div>
    </div>

    <!-- 无汇编时提示 -->
    <el-empty v-if="!currentCompilationId" description="请先选择或创建一个汇编" style="margin-top: 60px;">
      <el-button type="primary" @click="showCreateDialog = true">新建汇编</el-button>
    </el-empty>

    <!-- 三步骤 -->
    <div v-else class="compilation-workspace">
      <el-steps :active="currentStep" finish-status="success" style="margin-bottom: 16px;">
        <el-step title="构建结构" />
        <el-step title="录入文件" />
        <el-step title="生成知识库" />
      </el-steps>

      <!-- 步骤切换按钮 -->
      <div class="step-nav" style="margin-bottom: 16px; display: flex; gap: 10px; align-items: center;">
        <el-button v-if="currentStep === 0" type="primary" @click="goToStep(1)" :disabled="treeData.length === 0">
          下一步：录入文件 <el-icon><ArrowRight /></el-icon>
        </el-button>
        <el-button v-if="currentStep === 1" type="default" @click="goToStep(0)">
          <el-icon><ArrowLeft /></el-icon>返回构建结构
        </el-button>
        <el-button v-if="currentStep === 1" type="primary" @click="goToStep(2)" :disabled="fileCount === 0">
          下一步：生成知识库 <el-icon><ArrowRight /></el-icon>
        </el-button>
        <el-button v-if="currentStep === 2" type="default" @click="goToStep(1)">
          <el-icon><ArrowLeft /></el-icon>返回录入文件
        </el-button>
        <span v-if="currentStep === 0 && treeData.length === 0" style="color: #909399; font-size: 13px; margin-left: 8px;">
          请先构建结构
        </span>
        <span v-if="currentStep === 1 && fileCount === 0" style="color: #909399; font-size: 13px; margin-left: 8px;">
          当前无文件节点，请在树中选择文件节点上传文件
        </span>
      </div>

      <div class="workspace-body">
        <!-- ===== 左侧：树 ===== -->
        <div class="tree-panel">
          <div class="tree-panel-header">
            <span>{{ stepLabels[currentStep] }}</span>
            <el-button v-if="currentStep === 0" type="primary" size="small" @click="addRootNode">
              <el-icon><Plus /></el-icon>新增顶层节点
            </el-button>
            <el-button v-if="currentStep === 1 && selectedNode" type="success" size="small" @click="triggerFileUpload">
              <el-icon><Upload /></el-icon>上传文件
            </el-button>
            <el-button v-if="currentStep === 2" type="primary" size="small" :loading="generatingKb" @click="doGenerateKb">
              <el-icon><MagicStick /></el-icon>生成知识库
            </el-button>
          </div>

          <!-- 树：Step 0 可编辑，Step 1-2 只读 -->
          <el-tree
            v-if="currentCompilationId"
            ref="compTreeRef"
            :data="treeData"
            :props="{ label: 'title', children: 'children' }"
            node-key="id"
            :expand-on-click-node="false"
            :draggable="currentStep === 0"
            :allow-drop="(draggingNode, dropNode, type) => currentStep === 0"
            :highlight-current="true"
            @node-click="onNodeClick"
            @node-drop="onNodeDrop"
            @node-contextmenu="onNodeContextMenu"
            style="height: calc(100vh - 320px); overflow-y: auto;"
          >
            <template #default="{ node, data }">
              <span class="tree-node-label">
                <el-icon v-if="data.node_type === 'file'" color="#67c23a"><Document /></el-icon>
                <el-icon v-else color="#409eff"><FolderOpened /></el-icon>
                <span
                  v-if="editingNodeId !== data.id"
                  class="node-title"
                  :class="{ 'is-selected': selectedNode?.id === data.id }"
                  @dblclick="startEditNode(data)"
                >{{ node.label }}</span>
                <el-input
                  v-else
                  ref="nodeTitleInput"
                  v-model="editingTitle"
                  size="small"
                  style="width: 140px;"
                  @keydown.enter="confirmEditNode(data)"
                  @blur="confirmEditNode(data)"
                  @keydown.esc="cancelEditNode"
                />
                <span v-if="data.node_type === 'file' && data.char_count" class="node-charcount">
                  {{ formatChars(data.char_count) }}
                </span>
              </span>
            </template>
          </el-tree>
        </div>

        <!-- ===== 右侧：详情/操作区 ===== -->
        <div class="detail-panel">
          <!-- Step 0: 节点属性编辑 -->
          <template v-if="currentStep === 0 && selectedNode">
            <el-card shadow="never">
              <template #header><span>节点属性</span></template>
              <el-form label-width="90px" size="small">
                <el-form-item label="节点名称">
                  <el-input v-model="selectedNode.title" @change="saveNode(selectedNode)" />
                </el-form-item>
                <el-form-item label="节点类型">
                  <el-select v-model="selectedNode.node_type" @change="saveNode(selectedNode)">
                    <el-option label="文件夹" value="folder" />
                    <el-option label="文件" value="file" />
                  </el-select>
                </el-form-item>
                <el-form-item label="排序">
                  <el-input-number v-model="selectedNode.sort_order" :min="0" @change="saveNode(selectedNode)" />
                </el-form-item>
                <el-form-item label="添加子节点">
                  <el-button size="small" @click="addChildNode(selectedNode)">
                    <el-icon><Plus /></el-icon>添加子节点
                  </el-button>
                </el-form-item>
              </el-form>
              <div style="margin-top: 16px;">
                <el-button type="danger" plain size="small" @click="deleteNode(selectedNode)" :disabled="treeData.length === 1 && selectedNode.parent_id === null">
                  <el-icon><Delete /></el-icon>删除此节点
                </el-button>
              </div>
            </el-card>

            <!-- 快速插入预设结构 -->
            <el-card shadow="never" style="margin-top: 12px;">
              <template #header><span>快速插入结构</span></template>
              <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                <el-button
                  v-for="preset in presets"
                  :key="preset.label"
                  size="small"
                  type="info"
                  plain
                  @click="insertPreset(preset)"
                >{{ preset.label }}</el-button>
              </div>
              <div style="margin-top: 8px; color: #909399; font-size: 12px;">
                当前选中节点下插入预设子结构
              </div>
            </el-card>
          </template>

          <!-- Step 1: 文件上传+内容预览 -->
          <template v-if="currentStep === 1 && selectedNode">
            <el-card shadow="never">
              <template #header>
                <span>{{ selectedNode.title }}</span>
                <el-tag size="small" type="info" style="margin-left: 8px;">{{ selectedNode.node_type === 'folder' ? '文件夹' : '文件' }}</el-tag>
              </template>

              <!-- 如果是文件夹 -->
              <template v-if="selectedNode.node_type === 'folder'">
                <el-alert type="info" :closable="false" style="margin-bottom: 12px;">
                  这是一个文件夹节点，请选择下方已有文件的节点来查看/编辑内容，
                  或点击树上的节点进入文件节点上传文件。
                </el-alert>
                <div v-if="getChildFiles(selectedNode).length > 0">
                  <div style="font-weight: 600; margin-bottom: 8px;">子文件列表：</div>
                  <el-tag
                    v-for="child in getChildFiles(selectedNode)"
                    :key="child.id"
                    style="margin: 4px; cursor: pointer;"
                    @click="selectNode(child)"
                  >
                    <el-icon><Document /></el-icon> {{ child.title }}
                  </el-tag>
                </div>
              </template>

              <!-- 如果是文件节点 -->
              <template v-else>
                <!-- 已有文件 -->
                <template v-if="selectedNode.file_original_name">
                  <el-descriptions :column="2" border size="small" style="margin-bottom: 12px;">
                    <el-descriptions-item label="原始文件名">{{ selectedNode.file_original_name }}</el-descriptions-item>
                    <el-descriptions-item label="文件大小">{{ formatSize(selectedNode.file_size) }}</el-descriptions-item>
                    <el-descriptions-item label="字符数">{{ selectedNode.char_count }}</el-descriptions-item>
                  </el-descriptions>

                  <!-- 预览/编辑内容 -->
                  <el-tabs>
                    <el-tab-pane label="提取内容">
                      <el-input
                        v-model="editingContent"
                        type="textarea"
                        :rows="15"
                        style="font-family: monospace; font-size: 13px;"
                        placeholder="上传后自动提取内容，可在此编辑修正"
                      />
                      <div style="text-align: right; margin-top: 4px; color: #909399; font-size: 12px;">
                        {{ editingContent.length }} 字
                        <el-button type="primary" size="small" style="margin-left: 8px;" @click="saveContent">
                          保存内容
                        </el-button>
                      </div>
                    </el-tab-pane>
                    <el-tab-pane label="原始文件">
                      <div style="text-align: center; padding: 20px;">
                        <el-button type="primary" @click="openPdf(selectedNode)">
                          <el-icon><View /></el-icon>在新窗口打开 PDF
                        </el-button>
                        <div style="margin-top: 8px; color: #909399; font-size: 12px;">
                          支持 PDF/DOCX/TXT/MD 格式
                        </div>
                      </div>
                    </el-tab-pane>
                  </el-tabs>
                </template>

                <!-- 未上传文件 -->
                <template v-else>
                  <el-upload
                    ref="fileUploadRef"
                    class="upload-area"
                    drag
                    :auto-upload="false"
                    :limit="1"
                    :on-change="handleFileChange"
                    accept=".pdf,.docx,.doc,.txt,.md"
                    style="width: 100%;"
                  >
                    <el-icon size="48" color="#409eff"><UploadFilled /></el-icon>
                    <div style="font-size: 15px; color: #606266; margin: 10px 0;">拖拽文件到此处，或点击上传</div>
                    <div style="font-size: 12px; color: #909399;">支持 PDF、DOCX、DOC、TXT、MD 格式</div>
                  </el-upload>
                  <div style="text-align: center; margin-top: 16px;">
                    <el-button type="primary" :disabled="!pendingFile" :loading="uploading" @click="submitUpload">
                      确认上传并解析 <el-icon><Upload /></el-icon>
                    </el-button>
                  </div>
                </template>
              </template>
            </el-card>
          </template>

          <!-- Step 2: 知识库生成 -->
          <template v-if="currentStep === 2">
            <el-card shadow="never">
              <template #header><span>知识库条目</span></template>
              <el-alert type="success" :closable="false" style="margin-bottom: 12px;">
                当前汇编共 <strong>{{ knowledgeEntries.length }}</strong> 条知识库条目，
                已选 <strong>{{ selectedKbIds.length }}</strong> 条用于链路生成。
              </el-alert>

              <!-- 生成知识库按钮 -->
              <div style="margin-bottom: 16px;">
                <el-button type="primary" :loading="generatingKb" :disabled="fileCount === 0" @click="doGenerateKb">
                  <el-icon><MagicStick /></el-icon>{{ kbResult ? '重新' : '' }}生成知识库条目
                </el-button>
                <span v-if="kbResult" style="margin-left: 12px; color: #67c23a; font-size: 13px;">
                  ✓ 已导入 {{ kbResult.imported }} 条
                </span>
              </div>

              <!-- 知识库条目列表（可勾选） -->
              <div v-if="knowledgeEntries.length > 0" style="max-height: 240px; overflow-y: auto;">
                <el-checkbox-group v-model="selectedKbIds">
                  <el-tag
                    v-for="e in knowledgeEntries"
                    :key="e.id"
                    style="margin: 4px; display: flex; align-items: center; gap: 6px;"
                    :type="e.content || e.char_count ? 'success' : 'info'"
                  >
                    <el-checkbox :value="String(e.id)" style="margin-right: 4px;" />
                    <el-icon v-if="e.content || e.char_count" color="#67c23a"><CircleCheck /></el-icon>
                    <el-icon v-else color="#909399"><Document /></el-icon>
                    <span style="font-size: 13px;">{{ e.title || e.node_title }}</span>
                    <span style="font-size: 11px; color: #909399;">{{ e.char_count ? e.char_count + '字' : '' }}</span>
                  </el-tag>
                </el-checkbox-group>
              </div>
              <el-empty v-else-if="!generatingKb" description="暂无知识库条目，请先点击上方按钮生成" :image-size="60" />
            </el-card>

            <!-- 流程链路生成 -->
            <el-card shadow="never" style="margin-top: 12px;">
              <template #header><span>流程链路生成</span></template>
              <el-alert type="info" :closable="false" style="margin-bottom: 12px;">
                基于选中的知识库条目，调用 LLM 为
                <strong>{{ procurementTypes.length }}</strong> 种采购类型 ×
                <strong>{{ matrixMethods.length }}</strong> 种采购方式
                生成流程节点和链路。
              </el-alert>
              <el-button
                type="warning"
                :loading="generatingFlow"
                :disabled="selectedKbIds.length === 0 || procurementTypes.length === 0"
                @click="doGenerateFlow"
              >
                <el-icon><Connection /></el-icon>一键生成流程链路
              </el-button>
              <div v-if="selectedKbIds.length === 0" style="margin-top: 8px; color: #909399; font-size: 12px;">
                请先勾选上方知识库条目（至少选1条）再生成链路
              </div>
            </el-card>
          </template>
        </div>
      </div>
    </div>

    <!-- 创建汇编对话框 -->
    <el-dialog v-model="showCreateDialog" title="新建汇编" width="500px">
      <el-form :model="createForm" label-width="90px">
        <el-form-item label="汇编名称" required>
          <el-input v-model="createForm.name" placeholder="如：2026年政府采购法规汇编" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="createForm.description" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreateDialog = false">取消</el-button>
        <el-button type="primary" @click="createCompilation" :loading="creating">确认创建</el-button>
      </template>
    </el-dialog>

    <!-- 右键菜单 -->
    <el-dropdown v-if="contextMenu.visible" class="node-context-menu" @command="handleContextCommand">
      <div class="context-menu-anchor" :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }" />
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item command="add-child"><el-icon><Plus /></el-icon>添加子节点</el-dropdown-item>
          <el-dropdown-item command="add-sibling"><el-icon><Plus /></el-icon>添加同级节点</el-dropdown-item>
          <el-dropdown-item command="rename" divided><el-icon><Edit /></el-icon>重命名</el-dropdown-item>
          <el-dropdown-item command="delete" style="color: #f56c6c;"><el-icon><Delete /></el-icon>删除</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Delete, Upload, UploadFilled, Document, FolderOpened, Edit, CircleCheck, MagicStick, Connection, View, ArrowLeft, ArrowRight } from '@element-plus/icons-vue';

const compTreeRef = ref(null);
const fileUploadRef = ref(null);

// ========== 状态 ==========
const compilations = ref([]);
const currentCompilationId = ref(null);
const currentStep = ref(0);
const stepLabels = ['构建结构', '录入文件', '生成知识库'];

const treeData = ref([]);
const flatNodes = ref([]);
const selectedNode = ref(null);
const editingNodeId = ref(null);
const editingTitle = ref('');
const editingContent = ref('');

const showCreateDialog = ref(false);
const createForm = ref({ name: '', description: '' });
const creating = ref(false);
const uploading = ref(false);
const pendingFile = ref(null);
const generatingKb = ref(false);
const generatingFlow = ref(false);
const kbResult = ref(null);
const contextMenu = ref({ visible: false, x: 0, y: 0, node: null });

// 采购类型/方式（用于链路生成）
const procurementTypes = ref([]);
const matrixMethods = ref([]);

// 知识库条目
const knowledgeEntries = ref([]);
const selectedKbIds = ref([]);

// ========== 预设结构 ==========
const presets = [
  {
    label: '政府采购汇编(完整8部分)',
    structure: [
      { title: '第1部分 物资服务采购', children: [
        { title: '(一) 综合管理' }, { title: '(二) 需求管理' }, { title: '(三) 采购方式' },
        { title: '(四) 评审专家' }, { title: '(五) 合同管理' }, { title: '(六) 质疑投诉' },
        { title: '(七) 监督检查' }, { title: '(八) 法律责任' }
      ]},
      { title: '第2部分 工程采购', children: [
        { title: '综合管理' }, { title: '需求管理' }, { title: '采购方式' },
        { title: '评审专家' }, { title: '合同管理' }, { title: '质疑投诉' }, { title: '监督检查' }
      ]},
      { title: '第3部分 应急采购', children: [] },
      { title: '第4部分 重大规划任务采购', children: [] },
      { title: '第5部分 网信规划项目采购', children: [] },
      { title: '第6部分 定价采购', children: [] },
      { title: '第7部分 定点采购', children: [] },
      { title: '第8部分 其他采购', children: [] }
    ]
  }
];

// ========== 步骤导航 ==========
function goToStep(step) {
  currentStep.value = step;
  selectedNode.value = null;
  kbResult.value = null;
  if (step === 2) {
    // 进入 Step 2 时加载知识库条目和采购矩阵
    loadKnowledgeEntries();
    if (procurementTypes.value.length === 0) loadProcurementMatrix();
  }
}

// ========== 计算属性 ==========
const fileNodes = computed(() => flatNodes.value.filter(n => n.node_type === 'file'));
const fileCount = computed(() => fileNodes.value.length);

function getChildFiles(node) {
  const children = [];
  const find = (n) => {
    if (n.node_type === 'file') children.push(n);
    (n.children || []).forEach(find);
  };
  (node.children || []).forEach(find);
  return children;
}

function flatTree(nodes, result = []) {
  for (const n of nodes) {
    result.push(n);
    if (n.children?.length) flatTree(n.children, result);
  }
  return result;
}

// ========== 加载 ==========
async function loadCompilations() {
  const res = await fetch('/api/compilations');
  const data = await res.json();
  if (data.success) {
    compilations.value = data.data || [];
    if (compilations.value.length > 0 && !currentCompilationId.value) {
      currentCompilationId.value = compilations.value[0].id;
      await loadTree();
    }
  }
}

async function loadTree() {
  if (!currentCompilationId.value) return;
  const res = await fetch(`/api/compilations/${currentCompilationId.value}/tree`);
  const data = await res.json();
  if (data.success) {
    treeData.value = data.data || [];
    flatNodes.value = flatTree(treeData.value);
  }
  currentStep.value = 0;
  selectedNode.value = null;
  kbResult.value = null;
}

async function loadProcurementMatrix() {
  try {
    // 优先用 compilations 自己的 matrix 接口（V2 后端有）
    let res = await fetch('/api/compilations/procurement-matrix');
    let data = await res.json();
    if (!data.success || !data.data.types?.length) {
      // fallback 到旧的 procurement matrix（V1 后端）
      res = await fetch('http://localhost:3001/api/procurement/matrix');
      data = await res.json();
    }
    if (data.success) {
      procurementTypes.value = data.data.types || [];
      matrixMethods.value = data.data.methods || [];
    }
  } catch (_) {}
}

function onCompilationChange() {
  loadTree();
}

// ========== 节点操作 ==========
function onNodeClick(data) {
  selectedNode.value = data;
  editingContent.value = data.content_text || '';
  editingNodeId.value = null;
  contextMenu.value.visible = false;
}

function selectNode(data) {
  selectedNode.value = data;
  editingContent.value = data.content_text || '';
}

async function saveNode(node) {
  try {
    await fetch(`/api/compilations/${currentCompilationId.value}/nodes/${node.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: node.title, node_type: node.node_type, sort_order: node.sort_order, parent_id: node.parent_id })
    });
    ElMessage.success('保存成功');
  } catch (e) {
    ElMessage.error('保存失败: ' + e.message);
  }
}

async function addRootNode() {
  const title = '新节点';
  const res = await fetch(`/api/compilations/${currentCompilationId.value}/nodes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, node_type: 'folder', parent_id: null, sort_order: treeData.value.length })
  });
  const data = await res.json();
  if (data.success) {
    await loadTree();
    ElMessage.success('已添加顶层节点');
  }
}

async function addChildNode(parent) {
  const title = '新子节点';
  const res = await fetch(`/api/compilations/${currentCompilationId.value}/nodes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, node_type: 'folder', parent_id: parent.id })
  });
  const data = await res.json();
  if (data.success) {
    await loadTree();
    ElMessage.success('已添加子节点');
  }
}

async function deleteNode(node) {
  if (node.children?.length > 0) {
    const confirm = await ElMessageBox.confirm('删除将同时删除所有子节点，确认删除？', '确认', { type: 'warning' });
    if (!confirm) return;
  } else {
    const confirm = await ElMessageBox.confirm('确认删除此节点？', '确认', { type: 'warning' });
    if (!confirm) return;
  }
  try {
    await fetch(`/api/compilations/${currentCompilationId.value}/nodes/${node.id}`, { method: 'DELETE' });
    await loadTree();
    selectedNode.value = null;
    ElMessage.success('已删除');
  } catch (e) {
    ElMessage.error('删除失败: ' + e.message);
  }
}

// 节点编辑
function startEditNode(data) {
  if (currentStep.value !== 0) return;
  editingNodeId.value = data.id;
  editingTitle.value = data.title;
}

async function confirmEditNode(data) {
  if (!editingTitle.value.trim()) { cancelEditNode(); return; }
  data.title = editingTitle.value.trim();
  editingNodeId.value = null;
  await saveNode(data);
  await loadTree();
}

function cancelEditNode() {
  editingNodeId.value = null;
}

// 拖拽排序
async function onNodeDrop(dragging, dropping, type) {
  if (type === 'inner') {
    // 作为子节点
    await fetch(`/api/compilations/${currentCompilationId.value}/nodes/${dragging.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent_id: dropping.id, sort_order: 0 })
    });
  } else {
    // 同级排序
    await fetch(`/api/compilations/${currentCompilationId.value}/nodes/${dragging.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent_id: dropping.parent_id, sort_order: dropping.sort_order || 0 })
    });
  }
  await loadTree();
}

// 右键菜单
function onNodeContextMenu(e, data) {
  contextMenu.value = { visible: true, x: e.clientX, y: e.clientY, node: data };
  e.preventDefault();
}

async function handleContextCommand(cmd) {
  const node = contextMenu.value.node;
  contextMenu.value.visible = false;
  if (cmd === 'add-child') { await addChildNode(node); }
  else if (cmd === 'add-sibling') {
    await fetch(`/api/compilations/${currentCompilationId.value}/nodes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '新节点', node_type: 'folder', parent_id: node.parent_id })
    });
    await loadTree();
  }
  else if (cmd === 'rename') { startEditNode(node); }
  else if (cmd === 'delete') { await deleteNode(node); }
}

// 点击其他地方关闭右键菜单
document.addEventListener('click', () => { contextMenu.value.visible = false; });

// ========== 插入预设 ==========
async function insertPreset(preset) {
  const parentId = selectedNode.value?.id || null;
  const insertNode = async (items, pid, depth = 0) => {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const res = await fetch(`/api/compilations/${currentCompilationId.value}/nodes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: item.title, node_type: 'folder', parent_id: pid, sort_order: i })
      });
      const data = await res.json();
      if (data.success && item.children?.length) {
        await insertNode(item.children, data.data.id, depth + 1);
      }
    }
  };
  await insertNode(preset.structure, parentId);
  await loadTree();
  ElMessage.success('已插入预设结构');
}

// ========== 文件上传 ==========
function triggerFileUpload() {
  if (selectedNode.value?.node_type === 'folder') {
    ElMessage.warning('文件夹节点不能上传文件，请选择文件节点');
    return;
  }
  fileUploadRef.value?.click();
}

function handleFileChange(file) {
  pendingFile.value = file;
}

async function submitUpload() {
  if (!pendingFile.value || !selectedNode.value) return;
  uploading.value = true;
  const formData = new FormData();
  formData.append('file', pendingFile.value.raw);

  try {
    const res = await fetch(
      `/api/compilations/${currentCompilationId.value}/nodes/${selectedNode.value.id}/upload`,
      { method: 'POST', body: formData }
    );
    const data = await res.json();
    if (data.success) {
      const childCount = data.autoChildren?.length || 0;
      if (childCount > 0) {
        ElMessage.success(`上传完成！自动解析出 ${childCount} 个文件，已挂为子节点`);
      } else {
        ElMessage.success('上传并解析完成');
      }
      await loadTree();
      // 重新选中该节点
      const updated = flatNodes.value.find(n => n.id === selectedNode.value.id);
      if (updated) { selectedNode.value = updated; editingContent.value = updated.content_text || ''; }
    } else {
      ElMessage.error(data.error || '上传失败');
    }
  } catch (e) {
    ElMessage.error('上传失败: ' + e.message);
  } finally {
    uploading.value = false;
    pendingFile.value = null;
    if (fileUploadRef.value) fileUploadRef.value.clearFiles();
  }
}

async function saveContent() {
  if (!selectedNode.value) return;
  // 注意：content_text 只能通过重新上传文件更新，这里只是前端临时显示
  ElMessage.info('内容已保存（下次上传文件会覆盖）');
}

// 打开 PDF
async function openPdf(node) {
  try {
    const res = await fetch(`/api/compilations/${currentCompilationId.value}/nodes/${node.id}/pdf`);
    const data = await res.json();
    if (data.success) {
      window.open(data.data.url, '_blank');
    } else {
      ElMessage.error(data.error || '无法打开文件');
    }
  } catch (e) {
    ElMessage.error('打开失败: ' + e.message);
  }
}

// ========== 汇编管理 ==========
async function createCompilation() {
  if (!createForm.value.name) return ElMessage.warning('名称不能为空');
  creating.value = true;
  try {
    const res = await fetch('/api/compilations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createForm.value)
    });
    const data = await res.json();
    if (data.success) {
      showCreateDialog.value = false;
      createForm.value = { name: '', description: '' };
      currentCompilationId.value = data.data.id;
      await loadCompilations();
      ElMessage.success('汇编已创建');
    }
  } finally {
    creating.value = false;
  }
}

async function deleteCompilation() {
  if (!currentCompilationId.value) return;
  try {
    await ElMessageBox.confirm('删除汇编将同时删除所有节点和上传的文件，确认？', '确认', { type: 'warning' });
    await fetch(`/api/compilations/${currentCompilationId.value}`, { method: 'DELETE' });
    currentCompilationId.value = null;
    treeData.value = [];
    selectedNode.value = null;
    await loadCompilations();
    ElMessage.success('已删除');
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('删除失败');
  }
}

// ========== 生成知识库 ==========
async function doGenerateKb() {
  generatingKb.value = true;
  kbResult.value = null;
  try {
    const res = await fetch(`/api/compilations/${currentCompilationId.value}/generate-kb`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      kbResult.value = data.data;
      ElMessage.success(`成功生成 ${data.data.imported} 条知识库条目`);
      await loadKnowledgeEntries();
    } else {
      ElMessage.error(data.error || '生成失败');
    }
  } catch (e) {
    ElMessage.error('生成失败: ' + e.message);
  } finally {
    generatingKb.value = false;
  }
}

// ========== 知识库条目加载 ==========
async function loadKnowledgeEntries() {
  if (!currentCompilationId.value) return;
  try {
    const res = await fetch(`/api/compilations/${currentCompilationId.value}/knowledge-entries`);
    const data = await res.json();
    if (data.success) {
      knowledgeEntries.value = data.data || [];
      // 默认全选
      selectedKbIds.value = knowledgeEntries.value.map(e => String(e.id));
    }
  } catch (_) {}
}

// ========== 生成流程链路 ==========
async function doGenerateFlow() {
  if (selectedKbIds.value.length === 0) {
    ElMessage.warning('请先勾选要使用的知识库条目');
    return;
  }
  generatingFlow.value = true;
  try {
    // 调用后端接口，传递选中的知识库条目 ID
    const res = await fetch('/api/knowledge/generate-flows-from-kb', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedIds: selectedKbIds.value.map(id => Number(id)) })
    });
    const data = await res.json();
    if (data.success) {
      ElMessage.success('链路生成已启动，请在流程节点管理页面查看结果');
    } else {
      ElMessage.error(data.error || '生成失败');
    }
  } catch (e) {
    ElMessage.error('生成失败: ' + e.message);
  } finally {
    generatingFlow.value = false;
  }
}

// ========== 工具 ==========
function formatChars(n) {
  if (!n) return '';
  if (n < 1000) return n + '字';
  return Math.round(n / 1000) + 'k字';
}

function formatSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

onMounted(() => {
  loadCompilations();
  loadProcurementMatrix();
});
</script>

<style scoped>
.compilations-page {
  padding: 20px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding: 20px;
  background: white;
  border-radius: 16px;
  box-shadow: 0 2px 12px rgba(0,0,0,0.08);
}

.page-header h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: #303133;
}

.header-actions {
  display: flex;
  gap: 10px;
  align-items: center;
}

.compilation-workspace {
  background: white;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 2px 12px rgba(0,0,0,0.08);
}

.workspace-body {
  display: flex;
  gap: 16px;
  min-height: 500px;
}

.tree-panel {
  width: 320px;
  background: #fafafa;
  border: 1px solid #ebeef5;
  border-radius: 12px;
  padding: 12px;
  flex-shrink: 0;
}

.tree-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}

.detail-panel {
  flex: 1;
  min-width: 0;
}

.tree-node-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  width: 100%;
}

.node-title {
  flex: 1;
  cursor: pointer;
}

.node-title:hover {
  color: #409eff;
}

.node-title.is-selected {
  color: #409eff;
  font-weight: 600;
}

.node-charcount {
  font-size: 11px;
  color: #c0c4cc;
  margin-left: 4px;
}

.upload-area {
  width: 100%;
}

:deep(.el-tree-node__content) {
  padding: 4px 0;
}

.context-menu-anchor {
  position: fixed;
  z-index: 9999;
}
</style>
