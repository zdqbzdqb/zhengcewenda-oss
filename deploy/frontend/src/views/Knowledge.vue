<template>
  <div class="knowledge-page">
    <div class="page-header">
      <h2>政策法规管理</h2>
      <div class="header-actions">
        <el-button type="info" @click="showBatchDialog">
          <el-icon><Setting /></el-icon>
          批量管理
        </el-button>
      </div>
    </div>

    <!-- 批量管理对话框 -->
    <el-dialog v-model="batchDialogVisible" title="批量管理" width="500px">
      <el-alert type="warning" :closable="false" style="margin-bottom: 16px;">
        <template #title>清空知识库</template>
        将清除所有法规内容和知识库条目，<strong>不会</strong>清除流程链路数据。此操作不可恢复。
      </el-alert>
      
      <el-form v-if="statsData" style="margin-bottom: 12px;">
        <el-alert type="info" :closable="false">
          当前知识库统计：法规 {{ statsData.regulations }} 条 | 知识库条目 {{ statsData.knowledgeBase }} 条
        </el-alert>
      </el-form>
      
      <el-form>
        <el-form-item label="输入管理员密码">
          <el-input v-model="clearPassword" type="password" placeholder="请输入管理员密码" show-password />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="batchDialogVisible = false">取消</el-button>
        <el-button type="danger" @click="handleClearAll" :loading="clearing">确认清除</el-button>
      </template>
    </el-dialog>



    <!-- 知识库树状视图 + 内容区 -->
    <div class="knowledge-layout">
      <!-- 左侧：树状导航 -->
      <div class="tree-panel">
        <div class="tree-header">
          <span style="font-weight: 600; font-size: 14px;">文档结构</span>
          <el-input v-model="searchKeyword" placeholder="搜索..." size="small" style="width: 140px;" clearable>
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
        </div>

        <!-- 按法规类型和级别分组 -->
        <div v-if="groupedRegulations.length > 0" class="tree-section">
          <el-tree
            v-for="group in groupedRegulations"
            :key="group.id"
            :data="[group]"
            :props="{ label: 'title', children: 'children' }"
            node-key="id"
            default-expand-all
            highlight-current
            @node-click="handleTreeNodeClick"
          >
            <template #default="{ node, data }">
              <span class="tree-node">
                <el-icon v-if="data.children?.length" :color="data.groupIcon || '#409eff'"><FolderOpened /></el-icon>
                <el-icon v-else color="#909399"><Document /></el-icon>
                <span class="node-label">{{ node.label }}</span>
                <el-tag v-if="data.regulation_type === 'internal' && data.internal_level" size="small" type="warning" style="margin-left: 4px;">{{ getLevelName(data.internal_level) }}</el-tag>
                <el-tag v-else-if="data.regulation_type === 'national'" size="small" type="danger" style="margin-left: 4px;">国家</el-tag>
                <span v-if="data.char_count" class="node-charcount">{{ formatChars(data.char_count) }}</span>
                <el-button v-if="!data.children?.length" size="small" type="danger" link @click.stop="deleteRegulation(data)" class="delete-reg-btn">
                  <el-icon><Delete /></el-icon>
                </el-button>
              </span>
            </template>
          </el-tree>
        </div>

        <el-empty v-if="regulations.length === 0 && !loading" description="暂无法规数据" />
      </div>

      <!-- 右侧：文档内容 -->
      <div class="content-panel">
        <div v-if="!currentDoc" class="content-empty">
          <el-empty description="点击左侧目录查看内容" />
        </div>
        <div v-else class="doc-viewer">
          <div class="doc-header">
            <div class="doc-title-row">
              <h3>{{ currentDoc.title }}</h3>
              <el-tag size="small">{{ currentDoc.level !== undefined ? `层级${currentDoc.level + 1}` : '' }}</el-tag>
            </div>
            <div class="doc-meta">
              <span v-if="currentDoc.source_file">{{ currentDoc.source_file }}</span>
              <span v-if="currentDoc.char_count">{{ formatChars(currentDoc.char_count) }}</span>
              <span>{{ currentDoc.created_at?.split('T')[0] }}</span>
            </div>
          </div>
          <div class="doc-content">{{ currentDoc.answer || currentDoc.content }}</div>
          <div class="doc-footer">
            <el-button type="primary" link @click="viewFullRegulation">
              查看完整法规原文
            </el-button>
          </div>
        </div>
      </div>
    </div>

    <!-- 查看完整法规原文对话框 -->
    <el-dialog v-model="regulationDialogVisible" :title="regulationTitle" width="800px" class="regulation-dialog">
      <div class="regulation-content">
        <pre>{{ regulationContent }}</pre>
      </div>
    </el-dialog>

    <!-- 上传对话框 -->
    <el-dialog v-model="uploadDialogVisible" title="上传政策法规" width="800px" @open="resetUploadState">
      <el-upload
        ref="uploadRef"
        class="upload-area"
        drag
        :auto-upload="false"
        :limit="5"
        :on-change="handleFileChange"
        :on-remove="handleFileRemove"
        accept=".txt,.md,.pdf,.doc,.docx,.jpg,.jpeg,.png,.bmp,.webp,.tiff"
        multiple
      >
        <el-icon size="48"><UploadFilled /></el-icon>
        <div class="upload-text">将文件拖拽到此处，或<em>点击上传</em></div>
        <div class="upload-hint">Supports: txt, md, pdf, doc, docx</div>
      </el-upload>

      <div v-if="uploadFiles.length > 0" style="margin-top: 20px;">
        <div style="font-weight: bold; margin-bottom: 10px;">文件状态：</div>
        <el-table :data="uploadFiles" size="small" border>
          <el-table-column prop="name" label="文件名" />
          <el-table-column label="状态" width="120">
            <template #default="{ row }">
              <span v-if="fileStatus[row.uid] === 'done'" style="color: #67C23A;">完成</span>
              <span v-else-if="fileStatus[row.uid] === 'processing'" style="color: #E6A23C;">识别中...</span>
              <span v-else style="color: #909399;">待处理</span>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <el-form label-width="80px" style="margin-top: 20px;">
        <el-form-item label="分类">
          <el-select v-model="uploadCategory" placeholder="选择分类">
            <el-option label="法律法规" value="法律" />
            <el-option label="行政法规" value="行政法规" />
            <el-option label="部门规章" value="部门规章" />
            <el-option label="地方性法规" value="地方性法规" />
            <el-option label="内部制度" value="内部制度" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="extractedText" label="识别结果">
          <el-input v-model="extractedText" type="textarea" :rows="8" style="font-family: monospace;" />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="uploadDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitUpload" :loading="uploading" :disabled="!allFilesReady">
          {{ uploading ? '上传中...' : '确认上传' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  Upload, UploadFilled, Document, FolderOpened, Search, Refresh, DocumentChecked, Folder, Timer, Setting, Delete
} from '@element-plus/icons-vue';

const loading = ref(false);
const batchDialogVisible = ref(false);
const clearPassword = ref('');
const clearing = ref(false);
const statsData = ref(null);
const uploadDialogVisible = ref(false); // 保留（上传已移至Admin.vue，但模板仍引用）

const uploadFiles = ref([]);
const uploadCategory = ref('内部制度');
const uploading = ref(false);
const extractedText = ref('');
const extracting = ref(false);
const fileStatus = ref({});
const uploadRef = ref(null);

// 法规数据
const regulations = ref([]);
const selectedDocId = ref(null);
const currentDoc = ref(null);
const searchKeyword = ref('');

// 内部法规级别
const internalLevels = ref([]);

const getLevelName = (levelNum) => {
  const lvl = internalLevels.value.find(l => l.level_number === levelNum);
  return lvl ? lvl.level_name : `${levelNum}级`;
};

const fetchInternalLevels = async () => {
  try {
    const res = await fetch('/api/regulation-levels');
    const data = await res.json();
    if (data.success) {
      internalLevels.value = data.data;
    }
  } catch (e) {
    console.error('获取内部法规级别失败:', e);
  }
};

// 按法规类型和级别分组
const groupedRegulations = computed(() => {
  if (!regulations.value.length) return [];

  const groups = [];
  const levelNamesMap = {};
  internalLevels.value.forEach(l => { levelNamesMap[l.level_number] = l.level_name; });

  // 国家法规
  const nationalItems = regulations.value.filter(r => r.regulation_type === 'national');
  if (nationalItems.length > 0) {
    groups.push({
      id: 'group-national',
      title: '🏛️ 国家法规',
      groupIcon: '#f56c6c',
      children: nationalItems.map(r => ({
        id: r.id,
        title: r.title,
        content: r.content,
        regulation_type: r.regulation_type,
        char_count: r.content?.length || 0,
        created_at: r.created_at,
        category: r.category
      }))
    });
  }

  // 内部法规（按级别分组）
  for (const level of internalLevels.value) {
    const levelItems = regulations.value.filter(r => r.regulation_type === 'internal' && r.internal_level === level.level_number);
    if (levelItems.length > 0) {
      groups.push({
        id: `group-internal-${level.level_number}`,
        title: `🏢 ${level.level_name}`,
        groupIcon: '#e6a23c',
        children: levelItems.map(r => ({
          id: r.id,
          title: r.title,
          content: r.content,
          regulation_type: r.regulation_type,
          internal_level: r.internal_level,
          char_count: r.content?.length || 0,
          created_at: r.created_at,
          category: r.category
        }))
      });
    }
  }

  return groups;
});

const filteredRegulations = computed(() => {
  if (!searchKeyword.value) return regulations.value;
  return regulations.value.filter(r =>
    r.title?.toLowerCase().includes(searchKeyword.value.toLowerCase())
  );
});

// 格式化字数
function formatChars(n) {
  if (!n) return '';
  if (n < 1000) return n + '字';
  return Math.round(n / 1000) + 'k字';
}

// 点击树节点
function handleTreeNodeClick(data) {
  if (data.children?.length) return; // 点击分组节点不处理
  selectedDocId.value = data.id;
  currentDoc.value = data;
}

// 查看完整法规原文
const regulationDialogVisible = ref(false);
const regulationContent = ref('');
const regulationTitle = ref('');

async function viewFullRegulation() {
  if (!currentDoc.value?.id) return;
  try {
    const res = await fetch(`/api/admin/regulations/${currentDoc.value.id}`);
    const data = await res.json();
    if (data.success && data.data) {
      regulationTitle.value = data.data.title;
      regulationContent.value = data.data.content || '（暂无内容）';
      regulationDialogVisible.value = true;
    } else {
      ElMessage.error('未找到法规原文');
    }
  } catch (e) {
    ElMessage.error('加载法规原文失败: ' + e.message);
  }
}

async function deleteRegulation(data) {
  try {
    await ElMessageBox.confirm(
      `确定要删除"${data.title}"吗？此操作不可恢复。`,
      '删除确认',
      { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' }
    );
    const res = await fetch(`/api/admin/regulations/${data.id}`, { method: 'DELETE' });
    const result = await res.json();
    if (result.success) {
      ElMessage.success('删除成功');
      if (currentDoc.value?.id === data.id) {
        currentDoc.value = null;
      }
      await fetchKnowledgeData();
    } else {
      ElMessage.error(result.error || '删除失败');
    }
  } catch (e) {
    if (e !== 'cancel') {
      ElMessage.error('删除失败: ' + e.message);
    }
  }
}

// 批量管理对话框
async function showBatchDialog() {
  batchDialogVisible.value = true;
  clearPassword.value = '';
  try {
    const res = await fetch('/api/knowledge/stats');
    const data = await res.json();
    if (data.success) statsData.value = data.data;
  } catch (e) {
    console.error('获取统计失败:', e);
  }
}

// 获取法规数据
async function fetchKnowledgeData() {
  loading.value = true;
  try {
    const res = await fetch('/api/admin/regulations');
    const data = await res.json();
    if (data.success) {
      regulations.value = data.data || [];
    }
  } catch (e) {
    console.error('获取法规失败:', e);
  } finally {
    loading.value = false;
  }
}

async function handleClearAll() {
  if (!clearPassword.value) {
    ElMessage.warning('请输入管理员密码');
    return;
  }
  clearing.value = true;
  try {
    const res = await fetch('/api/knowledge/clear-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: clearPassword.value })
    });
    const data = await res.json();
    if (data.success) {
      ElMessage.success('已清除所有数据');
      batchDialogVisible.value = false;
      await fetchKnowledgeData();
      statsData.value = null;
    } else {
      ElMessage.error(data.error || '清除失败');
    }
  } catch (e) {
    ElMessage.error('清除失败: ' + e.message);
  } finally {
    clearing.value = false;
  }
}

// 上传相关
const resetUploadState = () => {
  uploadFiles.value = [];
  extractedText.value = '';
  fileStatus.value = {};
};

const handleFileChange = async (file) => {
  uploadFiles.value.push(file);
  fileStatus.value[file.uid] = 'pending';
  await extractFileText(file);
};

const handleFileRemove = (file) => {
  const index = uploadFiles.value.findIndex(f => f.uid === file.uid);
  if (index > -1) uploadFiles.value.splice(index, 1);
  delete fileStatus.value[file.uid];
};

const extractFileText = async (file) => {
  fileStatus.value[file.uid] = 'processing';
  extracting.value = true;
  const formData = new FormData();
  formData.append('document', file.raw);
  formData.append('preview', 'true');

  try {
    const res = await fetch('/api/knowledge/documents/preview', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (data.success && data.data.content) {
      extractedText.value += (extractedText.value ? '\n\n--- ' + file.name + ' ---\n\n' : '') + data.data.content;
    }
  } catch (e) {
    console.error('提取文字失败:', e);
  }
  extracting.value = false;
  fileStatus.value[file.uid] = 'done';
};

const submitUpload = async () => {
  if (extracting.value) {
    ElMessage.warning('正在提取文字，请稍候...');
    return;
  }
  if (uploadFiles.value.length === 0) return ElMessage.warning('请选择文件');

  uploading.value = true;
  const formData = new FormData();
  uploadFiles.value.forEach(f => formData.append('documents', f.raw));
  formData.append('category', uploadCategory.value);
  if (extractedText.value) formData.append('edited_content', extractedText.value);

  try {
    const res = await fetch('/api/knowledge/documents/batch-upload', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (data.success) {
      ElMessage.success(`成功上传 ${data.data.length} 个文件`);
      uploadDialogVisible.value = false;
      resetUploadState();
      fetchKnowledgeData();
    } else {
      ElMessage.error(data.error || '上传失败');
    }
  } catch (error) {
    ElMessage.error('上传失败: ' + error.message);
  } finally {
    uploading.value = false;
  }
};

const stats = computed(() => ({
  total: treeData.value.length + flatDocuments.value.length,
  laws: 0,
  internal: treeData.value.length,
  recent: 0
}));

const getCategoryType = (cat) => {
  const map = { '法律': 'success', '行政法规': 'success', '部门规章': 'primary', '地方性法规': 'warning', '内部制度': 'info' };
  return map[cat] || 'info';
};

onMounted(() => {
  fetchKnowledgeData();
  fetchInternalLevels();
});
</script>

<style scoped>
.knowledge-page {
  padding: 20px;
  height: calc(100vh - 120px);
  display: flex;
  flex-direction: column;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding: 20px;
  background: white;
  border-radius: 16px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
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
}

.knowledge-layout {
  display: flex;
  gap: 16px;
  flex: 1;
  min-height: 0;
}

.tree-panel {
  width: 320px;
  min-width: 280px;
  background: white;
  border-radius: 12px;
  padding: 16px;
  overflow-y: auto;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
}

.tree-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #ebeef5;
}

.tree-section {
  margin-bottom: 16px;
}

.tree-section-label {
  font-size: 12px;
  color: #909399;
  margin-bottom: 8px;
  padding-left: 4px;
}

.tree-node {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  max-width: 100%;
  overflow: hidden;
}

.node-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-charcount {
  font-size: 11px;
  color: #c0c4cc;
  white-space: nowrap;
  flex-shrink: 0;
}

.delete-reg-btn {
  opacity: 0;
  transition: opacity 0.2s;
  flex-shrink: 0;
}

.tree-node:hover .delete-reg-btn {
  opacity: 1;
}

.flat-doc-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  color: #606266;
  transition: all 0.2s;
}

.flat-doc-item:hover {
  background: #f5f7fa;
  color: #409eff;
}

.flat-doc-item.active {
  background: #ecf5ff;
  color: #409eff;
}

.flat-doc-item.doc-selected {
  background: #f0f9eb;
  color: #67c23a;
}

.content-panel {
  flex: 1;
  background: white;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
  display: flex;
  flex-direction: column;
}

.content-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.doc-viewer {
  flex: 1;
  padding: 24px;
  overflow-y: auto;
}

.doc-header {
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #ebeef5;
}

.doc-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}

.doc-title-row h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #303133;
}

.doc-meta {
  display: flex;
  gap: 16px;
  font-size: 12px;
  color: #909399;
}

.doc-content {
  white-space: pre-wrap;
  line-height: 1.8;
  font-size: 14px;
  color: #606266;
  max-height: 60vh;
  overflow-y: auto;
}

.doc-footer {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid #ebeef5;
}

.upload-area {
  width: 100%;
}

.upload-text {
  font-size: 16px;
  color: #606266;
  margin: 10px 0;
}

.upload-hint {
  font-size: 12px;
  color: #909399;
}

.regulation-content {
  max-height: 70vh;
  overflow-y: auto;
  padding: 16px;
  background: #f5f7fa;
  border-radius: 8px;
}

.regulation-content pre {
  white-space: pre-wrap;
  word-wrap: break-word;
  line-height: 1.8;
  font-size: 14px;
  color: #303133;
  margin: 0;
  font-family: 'Microsoft YaHei', sans-serif;
}

.delete-reg-btn {
  opacity: 0;
  transition: opacity 0.2s;
}

.tree-node:hover .delete-reg-btn {
  opacity: 1;
}
</style>
