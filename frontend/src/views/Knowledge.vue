<template>
  <div class="knowledge-page">
    <div class="page-header">
      <h2>政策法规管理</h2>
      <div class="header-actions">
        <el-button v-if="selectedRegulations.length > 0" type="success" @click="showExportDialog">
          <el-icon><Download /></el-icon>
          导出选中 ({{ selectedRegulations.length }})
        </el-button>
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
          当前知识库统计：源法规 {{ statsData.total || 0 }} 部 | 智能知识页 {{ statsData.wiki_pages || 0 }} 页 |
          场景页 {{ statsData.wiki_scenarios || 0 }} 页 | 检索块 {{ statsData.knowledge_chunks || 0 }} 条
        </el-alert>
      </el-form>
      
      <el-form v-if="false">
        <el-form-item label="输入管理员密码">
          <el-input v-model="clearPassword" type="password" placeholder="请输入管理员密码" show-password />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="batchDialogVisible = false">取消</el-button>
        <el-button type="danger" @click="handleClearAll" :loading="clearing">确认清除</el-button>
      </template>
    </el-dialog>



    <div class="knowledge-ops-panel">
      <div class="ops-heading">
        <div>
          <div class="ops-title">知识库构建状态</div>
          <div class="ops-subtitle">用于确认导入后的知识页、向量索引和轻量图谱是否已参与问答检索。</div>
        </div>
        <div class="ops-actions">
          <el-button size="small" @click="refreshKnowledgeOps" :loading="opsLoading.stats">
            <el-icon><Refresh /></el-icon>
            刷新状态
          </el-button>
          <el-button size="small" type="primary" @click="handleRebuildRetrievalIndexes" :loading="opsLoading.maintenance">
            维护检索索引
          </el-button>
          <el-button size="small" type="primary" plain @click="handleRefreshBM25" :loading="opsLoading.bm25">
            刷新 BM25
          </el-button>
          <el-button size="small" type="success" plain @click="handleRebuildEmbeddings" :loading="opsLoading.embeddings">
            重建向量
          </el-button>
          <el-button size="small" type="warning" plain @click="handleRebuildGraph" :loading="opsLoading.graph">
            重建图谱
          </el-button>
        </div>
      </div>

      <div class="ops-stat-grid">
        <div v-for="item in opsCards" :key="item.key" class="ops-stat-item">
          <div class="ops-stat-head">
            <span>{{ item.title }}</span>
            <el-tag size="small" :type="item.tagType">{{ item.tag }}</el-tag>
          </div>
          <div class="ops-stat-value">{{ item.value }}</div>
          <div class="ops-stat-meta">{{ item.meta }}</div>
        </div>
      </div>

      <div class="build-audit-panel">
        <div class="audit-head">
          <div>
            <div class="audit-title">构建验收</div>
            <div class="audit-subtitle">导入法规后检查知识块、Wiki、向量、图谱是否能被问答召回。</div>
          </div>
          <el-button size="small" type="success" @click="handleBuildAudit" :loading="opsLoading.audit">
            开始验收
          </el-button>
        </div>
        <el-input
          v-model="auditQueryText"
          type="textarea"
          :rows="3"
          resize="none"
          placeholder="每行一个验收问题，可直接使用默认问题"
        />
        <div v-if="buildAudit" class="audit-body">
          <div class="audit-score" :class="buildAudit.score?.status">
            <strong>{{ buildAudit.score?.percent || 0 }}%</strong>
            <span>通过 {{ buildAudit.score?.passed || 0 }}/{{ buildAudit.score?.total || 0 }} 项</span>
          </div>
          <div class="audit-metrics">
            <span>源法规 {{ buildAudit.stats?.sourceRegulations || 0 }}</span>
            <span>条款 {{ buildAudit.stats?.clauses || 0 }}</span>
            <span>检索块 {{ buildAudit.stats?.chunks || 0 }}</span>
            <span>Wiki {{ buildAudit.stats?.wikiPages || 0 }}</span>
            <span>向量 {{ buildAudit.stats?.embeddingsReady || 0 }}</span>
            <span>图谱关系 {{ buildAudit.stats?.graphRelations || 0 }}</span>
          </div>
          <div class="audit-query-list">
            <div v-for="item in buildAudit.retrieval" :key="item.query" class="audit-query-item">
              <div class="audit-query-head">
                <span>{{ item.query }}</span>
                <el-tag size="small" :type="item.total > 0 ? 'success' : 'danger'">召回 {{ item.total }}</el-tag>
              </div>
              <div class="audit-source-line">{{ formatAuditSources(item.sources) }}</div>
              <div v-for="evidence in item.top.slice(0, 3)" :key="`${item.query}-${evidence.rank}`" class="audit-evidence">
                #{{ evidence.rank }} {{ evidence.title || '未命名证据' }} · {{ formatRetrievalSources(evidence) }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="retrieval-preview-panel">
        <div class="preview-query-row">
          <el-input
            v-model="retrievalQuery"
            size="small"
            clearable
            placeholder="输入一个真实问题，诊断混合检索是否命中 Wiki / 向量 / 图谱"
            @keyup.enter="handlePreviewRetrieval"
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-button size="small" type="primary" @click="handlePreviewRetrieval" :loading="opsLoading.preview">
            诊断召回
          </el-button>
        </div>
        <div v-if="retrievalResults.length" class="preview-results">
          <div class="preview-summary">共融合 {{ retrievalTotal }} 条证据，展示前 {{ retrievalResults.length }} 条</div>
          <div v-for="item in retrievalResults" :key="`${item.rank}-${item.id}`" class="preview-result-item">
            <div class="preview-result-head">
              <span class="preview-rank">#{{ item.rank }}</span>
              <span class="preview-title">{{ item.title || '未命名证据' }}</span>
              <el-tag size="small" :type="getRetrievalTagType(item)">{{ formatRetrievalSources(item) }}</el-tag>
            </div>
            <div v-if="item.graphPath" class="preview-path">
              图谱路径：{{ item.graphPath.entityName || '实体' }} / {{ item.graphPath.relationType || '关联' }}
            </div>
            <div class="preview-text">{{ item.preview }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 知识库树状视图 + 内容区 -->
    <div class="knowledge-layout">
      <!-- 左侧：树状导航 -->
      <div class="tree-panel">
        <div class="tree-header">
          <div class="tree-title">
            <span>{{ knowledgeViewMode === 'wiki' ? '智能知识页' : '源条款追溯' }}</span>
            <small>{{ knowledgeViewMode === 'wiki' ? '问答优先使用的结构化知识' : '法规原文及条款，不代表智能问答层' }}</small>
          </div>
          <div class="tree-tools">
            <el-radio-group v-model="knowledgeViewMode" size="small">
              <el-radio-button label="wiki">知识页</el-radio-button>
              <el-radio-button label="source">源条款</el-radio-button>
            </el-radio-group>
            <el-input v-model="searchKeyword" placeholder="搜索..." size="small" clearable>
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
          </div>
        </div>

        <el-alert
          v-if="knowledgeViewMode === 'source'"
          class="source-layer-alert"
          type="info"
          :closable="false"
          title="这里是原文追溯层。短条款用于引用和溯源，不是系统生成回答时优先展示的智能知识页。"
        />

        <!-- 智能知识页 -->
        <div v-if="knowledgeViewMode === 'wiki' && groupedWikiPages.length > 0" class="tree-section">
          <el-tree
            v-for="group in groupedWikiPages"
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
                <el-icon v-else color="#409eff"><Document /></el-icon>
                <span class="node-label">{{ node.label }}</span>
                <el-tag v-if="data.page_type" :type="getWikiTypeTag(data.page_type)" size="small" style="margin-left: 4px;">
                  {{ getWikiTypeText(data.page_type) }}
                </el-tag>
                <span v-if="data.char_count" class="node-charcount">{{ formatChars(data.char_count) }}</span>
              </span>
            </template>
          </el-tree>
        </div>

        <!-- 按法规类型和级别分组 -->
        <div v-if="knowledgeViewMode === 'source' && groupedRegulations.length > 0" class="tree-section">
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
                <el-checkbox
                  v-if="!data.children?.length"
                  :model-value="selectedRegulations.includes(data.id)"
                  @change="toggleRegulationSelection(data.id)"
                  @click.stop
                  style="margin-right: 4px;"
                />
                <el-icon v-if="data.children?.length" :color="data.groupIcon || '#409eff'"><FolderOpened /></el-icon>
                <el-icon v-else color="#909399"><Document /></el-icon>
                <span class="node-label">{{ node.label }}</span>
                <el-tag v-if="data.status" :type="getStatusType(data.status)" size="small" style="margin-left: 4px;">
                  {{ getStatusText(data.status) }}
                </el-tag>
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

        <el-empty v-if="knowledgeViewMode === 'wiki' && wikiPages.length === 0 && !loading" description="暂无智能知识页" />
        <el-empty v-if="knowledgeViewMode === 'source' && regulations.length === 0 && !loading" description="暂无法规数据" />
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
              <el-tag v-if="currentDoc.view_type === 'wiki'" :type="getWikiTypeTag(currentDoc.page_type)" size="small">
                {{ getWikiTypeText(currentDoc.page_type) }}
              </el-tag>
              <el-tag v-if="currentDoc.level !== undefined" size="small">层级{{ currentDoc.level + 1 }}</el-tag>
              <el-tag v-if="currentDoc.status" :type="getStatusType(currentDoc.status)" size="small" style="margin-left: 8px;">
                {{ getStatusText(currentDoc.status) }}
              </el-tag>
              <el-tag v-if="currentDoc.version" size="small" type="info" style="margin-left: 8px;">
                版本 {{ currentDoc.version }}
              </el-tag>
            </div>
            <div class="doc-meta">
              <span v-if="currentDoc.source_file">{{ currentDoc.source_file }}</span>
              <span v-if="currentDoc.char_count">{{ formatChars(currentDoc.char_count) }}</span>
              <span v-if="currentDoc.effective_date_v2">生效日期: {{ currentDoc.effective_date_v2 }}</span>
              <span>{{ currentDoc.created_at?.split('T')[0] }}</span>
            </div>
            <div v-if="currentDoc.revision_notes" class="doc-revision-notes">
              <strong>修订说明:</strong> {{ currentDoc.revision_notes }}
            </div>
            <div v-if="currentDoc.view_type === 'wiki' && currentDoc.summary" class="doc-summary">
              {{ currentDoc.summary }}
            </div>
          </div>
          <div class="doc-content">{{ currentDoc.answer || currentDoc.content }}</div>
          <div v-if="currentDoc.view_type === 'wiki' && currentDoc.source_refs?.length" class="source-ref-list">
            <div class="source-ref-title">来源条款</div>
            <el-tag
              v-for="ref in currentDoc.source_refs.slice(0, 12)"
              :key="`${ref.sourceTitle}-${ref.clauseNumber}`"
              size="small"
              type="info"
            >
              {{ ref.sourceTitle }} 第{{ ref.clauseNumber || '-' }}条
            </el-tag>
          </div>
          <div v-if="currentDoc.view_type !== 'wiki'" class="doc-footer">
            <el-button type="primary" link @click="viewFullRegulation">
              查看完整法规原文
            </el-button>
            <el-button type="info" link @click="viewVersionHistory">
              查看版本历史
            </el-button>
            <el-button v-if="currentDoc.status === 'active'" type="warning" link @click="showReviseDialog">
              创建修订版本
            </el-button>
            <el-button v-if="currentDoc.status === 'active'" type="danger" link @click="abolishRegulation">
              废止法规
            </el-button>
            <el-button v-if="currentDoc.status === 'abolished'" type="success" link @click="restoreRegulation">
              恢复生效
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

    <!-- 版本历史对话框 -->
    <el-dialog v-model="historyDialogVisible" title="版本历史" width="900px">
      <el-timeline v-if="versionHistory.length > 0">
        <el-timeline-item
          v-for="ver in versionHistory"
          :key="ver.id"
          :timestamp="ver.effective_date_v2 || ver.created_at?.split('T')[0]"
          placement="top"
        >
          <el-card>
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <h4 style="margin: 0 0 8px 0;">
                  版本 {{ ver.version }}
                  <el-tag :type="getStatusType(ver.status)" size="small" style="margin-left: 8px;">
                    {{ getStatusText(ver.status) }}
                  </el-tag>
                </h4>
                <p v-if="ver.revision_notes" style="margin: 4px 0; color: #606266;">
                  {{ ver.revision_notes }}
                </p>
              </div>
              <el-button size="small" @click="viewVersionDetail(ver.id)">
                查看详情
              </el-button>
            </div>
          </el-card>
        </el-timeline-item>
      </el-timeline>
      <el-empty v-else description="暂无版本历史" />
    </el-dialog>

    <!-- 创建修订版本对话框 -->
    <el-dialog v-model="reviseDialogVisible" title="创建修订版本" width="600px">
      <el-form :model="reviseForm" label-width="100px">
        <el-form-item label="当前版本">
          <el-input :value="currentDoc?.version || '1.0'" disabled />
        </el-form-item>
        <el-form-item label="新版本号">
          <el-input :value="getNextVersion(currentDoc?.version)" disabled />
        </el-form-item>
        <el-form-item label="生效日期" required>
          <el-date-picker
            v-model="reviseForm.effective_date"
            type="date"
            placeholder="选择生效日期"
            style="width: 100%;"
            value-format="YYYY-MM-DD"
          />
        </el-form-item>
        <el-form-item label="修订说明" required>
          <el-input
            v-model="reviseForm.revision_notes"
            type="textarea"
            :rows="4"
            placeholder="请输入修订说明，例如：修订第3条、第5条内容..."
          />
        </el-form-item>
        <el-alert type="warning" :closable="false" style="margin-bottom: 16px;">
          创建修订版本后，当前版本将标记为"已修订"状态，新版本将成为生效版本。
        </el-alert>
      </el-form>
      <template #footer>
        <el-button @click="reviseDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmRevise" :loading="revising">
          确认创建
        </el-button>
      </template>
    </el-dialog>

    <!-- 导出对话框 -->
    <el-dialog v-model="exportDialogVisible" title="导出法规" width="500px">
      <el-form label-width="100px">
        <el-form-item label="导出格式">
          <el-radio-group v-model="exportFormat">
            <el-radio value="word">Word (.docx)</el-radio>
            <el-radio value="markdown">Markdown (.md)</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="选中法规">
          <el-tag>{{ selectedRegulations.length }} 条</el-tag>
        </el-form-item>
        <el-alert type="info" :closable="false" style="margin-bottom: 16px;">
          将导出法规的标题、分类、级别、生效日期和正文内容
        </el-alert>
      </el-form>
      <template #footer>
        <el-button @click="exportDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmExportRegulations" :loading="exporting">
          <el-icon><Download /></el-icon>确认导出
        </el-button>
      </template>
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
import { ref, computed, onMounted, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import api from '../api';
import {
  Upload, UploadFilled, Document, FolderOpened, Search, Refresh, DocumentChecked, Folder, Timer, Setting, Delete, Download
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
const wikiPages = ref([]);
const knowledgeViewMode = ref('wiki');
const selectedDocId = ref(null);
const currentDoc = ref(null);
const searchKeyword = ref('');
const indexStatus = ref(null);
const opsLoading = ref({
  stats: false,
  bm25: false,
  maintenance: false,
  embeddings: false,
  graph: false,
  audit: false,
  preview: false
});
const retrievalQuery = ref('如果在中标公示期，有人举报反馈问题，怎么处理？');
const retrievalResults = ref([]);
const retrievalTotal = ref(0);

// 导出相关
const auditQueryText = ref([
  '价格虚高问题处理应该怎么办',
  '达到多少金额需要公开招标',
  '评审专家无法继续评审如何处理',
  '中标公示期收到举报怎么处理'
].join('\n'));
const buildAudit = ref(null);

const selectedRegulations = ref([]);
const exportDialogVisible = ref(false);
const exportFormat = ref('word');
const exporting = ref(false);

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
  const keyword = searchKeyword.value.trim().toLowerCase();
  const sourceItems = keyword
    ? regulations.value.filter(r =>
        r.title?.toLowerCase().includes(keyword) ||
        r.content?.toLowerCase().includes(keyword)
      )
    : regulations.value;
  if (!sourceItems.length) return [];

  const groups = [];
  const levelNamesMap = {};
  internalLevels.value.forEach(l => { levelNamesMap[l.level_number] = l.level_name; });

  // 国家法规
  const nationalItems = sourceItems.filter(r => r.regulation_type === 'national');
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
        status: r.status,
        version: r.version,
        effective_date_v2: r.effective_date_v2,
        revision_notes: r.revision_notes,
        char_count: r.content?.length || 0,
        created_at: r.created_at,
        category: r.category
      }))
    });
  }

  // 内部法规（按级别分组）
  for (const level of internalLevels.value) {
    const levelItems = sourceItems.filter(r => r.regulation_type === 'internal' && r.internal_level === level.level_number);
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
          status: r.status,
          version: r.version,
          effective_date_v2: r.effective_date_v2,
          revision_notes: r.revision_notes,
          char_count: r.content?.length || 0,
          created_at: r.created_at,
          category: r.category
        }))
      });
    }
  }

  return groups;
});

const wikiTypeMeta = {
  scenario: { title: '场景页', tag: 'success', icon: '#67c23a' },
  topic: { title: '主题页', tag: 'primary', icon: '#409eff' },
  law_summary: { title: '法规总览', tag: 'warning', icon: '#e6a23c' },
  chapter_summary: { title: '章节总览', tag: 'info', icon: '#909399' },
  article_explain: { title: '条文页', tag: 'info', icon: '#909399' }
};

const getWikiTypeText = (type) => wikiTypeMeta[type]?.title || '知识页';
const getWikiTypeTag = (type) => wikiTypeMeta[type]?.tag || 'info';

const formatNumber = (value) => Number(value || 0).toLocaleString('zh-CN');

const formatDateTime = (value) => {
  if (!value) return '暂无更新时间';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '暂无更新时间';
  return date.toLocaleString('zh-CN', { hour12: false });
};

const opsCards = computed(() => {
  const stats = statsData.value || {};
  const bm25 = indexStatus.value || {};
  const dense = bm25.denseRetrieval || {};
  const graph = bm25.graph || {};

  return [
    {
      key: 'wiki',
      title: '智能知识页',
      value: formatNumber(stats.wiki_pages),
      tag: `${formatNumber(stats.wiki_scenarios)} 场景页`,
      tagType: 'success',
      meta: `主题页 ${formatNumber(stats.wiki_topics)}，问答优先使用这一层`
    },
    {
      key: 'chunks',
      title: '检索块',
      value: formatNumber(stats.knowledge_chunks),
      tag: `${formatNumber(stats.total)} 源法规`,
      tagType: 'info',
      meta: '用于召回和溯源，短碎块不再作为唯一回答依据'
    },
    {
      key: 'bm25',
      title: 'BM25 关键词索引',
      value: bm25.isReady ? '已就绪' : '未就绪',
      tag: `${formatNumber(bm25.documentCount)} 条`,
      tagType: bm25.isReady ? 'success' : 'warning',
      meta: bm25.lastRefreshTime ? `最近刷新 ${formatDateTime(bm25.lastRefreshTime)}` : '启动后尚未刷新'
    },
    {
      key: 'embedding',
      title: '向量索引',
      value: formatNumber(dense.total || stats.embeddings),
      tag: dense.enabled === false ? '已关闭' : (dense.model || '默认模型'),
      tagType: dense.errors > 0 ? 'danger' : 'primary',
      meta: `知识页 ${formatNumber(dense.wikiReady || stats.wiki_embeddings)}，检索块 ${formatNumber(dense.chunkReady || stats.chunk_embeddings)}，错误 ${formatNumber(dense.errors)}`
    },
    {
      key: 'graph',
      title: '轻量政策图谱',
      value: formatNumber(graph.entities || stats.graph_entities),
      tag: `${formatNumber(graph.relations || stats.graph_relations)} 关系`,
      tagType: graph.enabled === false ? 'info' : 'warning',
      meta: `来源链接 ${formatNumber(graph.sourceEntityLinks || stats.graph_links)}，图边 ${formatNumber(graph.graphEdges)}`
    }
  ];
});

function formatRetrievalSources(item) {
  const sources = item.retrievalSources?.length ? item.retrievalSources : [item.retrievalSource];
  const labelMap = {
    graph_policy_wiki: '图谱 Wiki',
    graph_knowledge_chunks: '图谱 Chunk',
    dense_policy_wiki: '向量 Wiki',
    dense_knowledge_chunks: '向量 Chunk',
    policy_wiki: 'Wiki',
    knowledge_chunks: 'Chunk',
    bm25: 'BM25'
  };
  return sources.map(source => labelMap[source] || source || '未知').join(' + ');
}

function getRetrievalTagType(item) {
  const sources = item.retrievalSources?.length ? item.retrievalSources : [item.retrievalSource];
  if (sources.some(source => String(source).includes('graph'))) return 'warning';
  if (sources.some(source => String(source).includes('dense'))) return 'success';
  if (sources.some(source => String(source).includes('wiki'))) return 'primary';
  return 'info';
}

function formatAuditSources(sources = {}) {
  const entries = Object.entries(sources);
  if (!entries.length) return '未召回到增强检索证据';
  return entries
    .map(([source, count]) => `${formatRetrievalSources({ retrievalSources: [source] })} ${count}`)
    .join('，');
}

watch(knowledgeViewMode, () => {
  selectedDocId.value = null;
  currentDoc.value = null;
});

const groupedWikiPages = computed(() => {
  const keyword = searchKeyword.value.trim().toLowerCase();
  const items = keyword
    ? wikiPages.value.filter(page =>
        page.title?.toLowerCase().includes(keyword) ||
        page.summary?.toLowerCase().includes(keyword) ||
        page.keywords_text?.toLowerCase().includes(keyword)
      )
    : wikiPages.value;

  const order = ['scenario', 'topic', 'law_summary', 'chapter_summary', 'article_explain'];
  return order
    .map(type => {
      const children = items
        .filter(page => page.page_type === type)
        .map(page => ({
          ...page,
          view_type: 'wiki',
          content: page.content || page.summary || '',
          created_at: page.updated_at
        }));
      if (!children.length) return null;
      return {
        id: `wiki-group-${type}`,
        title: `${getWikiTypeText(type)} (${children.length})`,
        groupIcon: wikiTypeMeta[type]?.icon,
        children
      };
    })
    .filter(Boolean);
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
  if (!currentDoc.value?.id || currentDoc.value.view_type === 'wiki') return;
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
  if (data.view_type === 'wiki') return;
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
  await fetchKnowledgeStats();
}

async function fetchKnowledgeStats() {
  try {
    const res = await api.getKnowledgeStats();
    if (res.data?.success) statsData.value = res.data.data;
  } catch (e) {
    console.error('获取统计失败:', e);
  }
}

async function fetchIndexStatus() {
  try {
    const res = await api.getBM25IndexStatus();
    if (res.data?.success) indexStatus.value = res.data.status || null;
  } catch (e) {
    console.error('获取索引状态失败:', e);
  }
}

async function refreshKnowledgeOps() {
  opsLoading.value.stats = true;
  try {
    await Promise.all([fetchKnowledgeStats(), fetchIndexStatus()]);
  } finally {
    opsLoading.value.stats = false;
  }
}

async function handleRefreshBM25() {
  opsLoading.value.bm25 = true;
  try {
    const res = await api.refreshBM25Index();
    if (res.data?.success) {
      indexStatus.value = {
        ...(indexStatus.value || {}),
        ...(res.data.status || {})
      };
      ElMessage.success('BM25 索引已刷新');
    } else {
      ElMessage.error(res.data?.error || 'BM25 索引刷新失败');
    }
  } catch (e) {
    ElMessage.error('BM25 索引刷新失败: ' + e.message);
  } finally {
    opsLoading.value.bm25 = false;
  }
}

async function handleRebuildRetrievalIndexes() {
  try {
    await ElMessageBox.confirm(
      '将统一维护 BM25、向量索引和轻量图谱。导入大量法规后建议执行一次。',
      '维护检索索引',
      { confirmButtonText: '开始维护', cancelButtonText: '取消', type: 'warning' }
    );
  } catch (e) {
    return;
  }

  opsLoading.value.maintenance = true;
  try {
    const res = await api.rebuildKnowledgeRetrievalIndexes({ forceEmbeddings: false });
    if (res.data?.success) {
      const result = res.data.data || {};
      const embeddings = result.embeddings || {};
      const graph = result.graph || {};
      ElMessage.success(`检索索引维护完成：向量新增/更新 ${embeddings.indexed || 0} 条，图谱关系 ${graph.relations || 0} 条`);
      await refreshKnowledgeOps();
    } else {
      ElMessage.error(res.data?.error || '检索索引维护失败');
    }
  } catch (e) {
    ElMessage.error('检索索引维护失败: ' + e.message);
  } finally {
    opsLoading.value.maintenance = false;
  }
}

async function handleRebuildEmbeddings() {
  try {
    await ElMessageBox.confirm(
      '将按当前知识页和检索块重建向量索引。数据较多时可能需要几分钟，期间不建议重复点击。',
      '重建向量索引',
      { confirmButtonText: '开始重建', cancelButtonText: '取消', type: 'warning' }
    );
  } catch (e) {
    return;
  }

  opsLoading.value.embeddings = true;
  try {
    const res = await api.rebuildKnowledgeEmbeddings({ force: false });
    if (res.data?.success) {
      const result = res.data.data || {};
      ElMessage.success(`向量索引重建完成：新增/更新 ${result.built || result.updated || 0} 条，跳过 ${result.skipped || 0} 条`);
      await refreshKnowledgeOps();
    } else {
      ElMessage.error(res.data?.error || '向量索引重建失败');
    }
  } catch (e) {
    ElMessage.error('向量索引重建失败: ' + e.message);
  } finally {
    opsLoading.value.embeddings = false;
  }
}

async function handleRebuildGraph() {
  try {
    await ElMessageBox.confirm(
      '将基于知识页和检索块重新抽取政策实体、关系和来源链接，用于图谱增强检索。',
      '重建政策图谱',
      { confirmButtonText: '开始重建', cancelButtonText: '取消', type: 'warning' }
    );
  } catch (e) {
    return;
  }

  opsLoading.value.graph = true;
  try {
    const res = await api.rebuildPolicyGraph();
    if (res.data?.success) {
      const result = res.data.data || {};
      ElMessage.success(`政策图谱重建完成：实体 ${result.entities || 0}，关系 ${result.relations || 0}`);
      await refreshKnowledgeOps();
    } else {
      ElMessage.error(res.data?.error || '政策图谱重建失败');
    }
  } catch (e) {
    ElMessage.error('政策图谱重建失败: ' + e.message);
  } finally {
    opsLoading.value.graph = false;
  }
}

async function handlePreviewRetrieval() {
  const query = retrievalQuery.value.trim();
  if (!query) {
    ElMessage.warning('请输入要诊断的问题');
    return;
  }

  opsLoading.value.preview = true;
  try {
    const res = await api.previewKnowledgeRetrieval(query, { limit: 12 });
    if (res.data?.success) {
      retrievalResults.value = res.data.data?.results || [];
      retrievalTotal.value = res.data.data?.total || retrievalResults.value.length;
      if (!retrievalResults.value.length) {
        ElMessage.warning('没有召回到可展示证据');
      }
    } else {
      ElMessage.error(res.data?.error || '检索诊断失败');
    }
  } catch (e) {
    ElMessage.error('检索诊断失败: ' + e.message);
  } finally {
    opsLoading.value.preview = false;
  }
}

async function handleBuildAudit() {
  const queries = auditQueryText.value
    .split(/\r?\n/)
    .map(item => item.trim())
    .filter(Boolean);

  if (!queries.length) {
    ElMessage.warning('请至少输入一个验收问题');
    return;
  }

  opsLoading.value.audit = true;
  try {
    const res = await api.auditKnowledgeBuild({ queries, limit: 12, top: 5 });
    if (res.data?.success) {
      buildAudit.value = res.data.data;
      const score = buildAudit.value.score || {};
      if (score.status === 'good') {
        ElMessage.success(`构建验收通过度 ${score.percent}%`);
      } else {
        ElMessage.warning(`构建验收通过度 ${score.percent || 0}%，建议检查未召回问题`);
      }
    } else {
      ElMessage.error(res.data?.error || '构建验收失败');
    }
  } catch (e) {
    ElMessage.error('构建验收失败: ' + e.message);
  } finally {
    opsLoading.value.audit = false;
  }
}

// 获取法规数据
async function fetchKnowledgeData() {
  loading.value = true;
  try {
    const [regRes, wikiRes] = await Promise.all([
      fetch('/api/admin/regulations'),
      fetch('/api/knowledge/wiki-pages')
    ]);
    const data = await regRes.json();
    const wikiData = await wikiRes.json();
    if (wikiData.success) {
      wikiPages.value = wikiData.data || [];
    }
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
  await ElMessageBox.confirm(
    '此操作将清空所有法规原文、知识页、检索块、向量索引和图谱索引，但不会删除流程链路。确认继续？',
    '确认清空知识库',
    { type: 'warning', confirmButtonText: '确认清空', cancelButtonText: '取消' }
  );
  clearing.value = true;
  try {
    const response = await api.clearAllData();
    const data = response.data;
    if (data.success) {
      ElMessage.success('已清除所有数据');
      batchDialogVisible.value = false;
      await fetchKnowledgeData();
      await fetchKnowledgeStats();
      await refreshKnowledgeOps();
    } else {
      ElMessage.error(data.error || '清除失败');
    }
  } catch (e) {
    if (e === 'cancel' || e === 'close') return;
    ElMessage.error('清除失败: ' + e.message);
  } finally {
    clearing.value = false;
  }
}

// ========== 版本管理功能 ==========

// 状态相关
const getStatusType = (status) => {
  return {
    'active': 'success',
    'revised': 'warning',
    'abolished': 'danger'
  }[status] || 'info';
};

const getStatusText = (status) => {
  return {
    'active': '生效中',
    'revised': '已修订',
    'abolished': '已废止'
  }[status] || '未知';
};

// 版本历史
const historyDialogVisible = ref(false);
const versionHistory = ref([]);

async function viewVersionHistory() {
  if (!currentDoc.value?.id) return;

  try {
    const res = await fetch(`/api/knowledge/regulations/${currentDoc.value.id}/history`);
    const data = await res.json();

    if (data.success) {
      versionHistory.value = data.data.versions || [];
      historyDialogVisible.value = true;
    } else {
      ElMessage.error(data.error || '获取版本历史失败');
    }
  } catch (e) {
    ElMessage.error('获取版本历史失败: ' + e.message);
  }
}

async function viewVersionDetail(versionId) {
  try {
    const res = await fetch(`/api/admin/regulations/${versionId}`);
    const data = await res.json();

    if (data.success && data.data) {
      regulationTitle.value = data.data.title + ' (版本 ' + data.data.version + ')';
      regulationContent.value = data.data.content || '（暂无内容）';
      regulationDialogVisible.value = true;
    } else {
      ElMessage.error('未找到该版本');
    }
  } catch (e) {
    ElMessage.error('加载版本详情失败: ' + e.message);
  }
}

// 创建修订版本
const reviseDialogVisible = ref(false);
const revising = ref(false);
const reviseForm = ref({
  effective_date: '',
  revision_notes: ''
});

function showReviseDialog() {
  reviseForm.value = {
    effective_date: new Date().toISOString().split('T')[0],
    revision_notes: ''
  };
  reviseDialogVisible.value = true;
}

function getNextVersion(currentVersion) {
  if (!currentVersion) return '2.0';
  const parts = currentVersion.split('.');
  const major = parseInt(parts[0]) || 1;
  return `${major + 1}.0`;
}

async function confirmRevise() {
  if (!reviseForm.value.effective_date) {
    ElMessage.warning('请选择生效日期');
    return;
  }
  if (!reviseForm.value.revision_notes) {
    ElMessage.warning('请输入修订说明');
    return;
  }

  try {
    await ElMessageBox.confirm(
      '创建修订版本后，当前版本将标记为"已修订"状态，新版本将成为生效版本。确定继续吗？',
      '确认创建修订版本',
      { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' }
    );

    revising.value = true;
    const res = await fetch(`/api/knowledge/regulations/${currentDoc.value.id}/revise`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify(reviseForm.value)
    });

    const data = await res.json();

    if (data.success) {
      ElMessage.success('修订版本创建成功');
      reviseDialogVisible.value = false;
      await fetchKnowledgeData();

      // 自动切换到新版本
      if (data.data?.new_regulation_id) {
        const newReg = regulations.value.find(r => r.id === data.data.new_regulation_id);
        if (newReg) {
          currentDoc.value = newReg;
        }
      }
    } else {
      ElMessage.error(data.error || '创建修订版本失败');
    }
  } catch (e) {
    if (e !== 'cancel') {
      ElMessage.error('创建修订版本失败: ' + e.message);
    }
  } finally {
    revising.value = false;
  }
}

// 废止法规
async function abolishRegulation() {
  try {
    const { value: reason } = await ElMessageBox.prompt(
      '请输入废止原因',
      '废止法规',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        inputPlaceholder: '例如：已被新法规替代',
        inputValidator: (value) => {
          if (!value) return '请输入废止原因';
          return true;
        }
      }
    );

    const res = await fetch(`/api/knowledge/regulations/${currentDoc.value.id}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({ status: 'abolished', reason })
    });

    const data = await res.json();

    if (data.success) {
      ElMessage.success('法规已废止');
      await fetchKnowledgeData();

      // 更新当前文档状态
      if (currentDoc.value) {
        currentDoc.value.status = 'abolished';
      }
    } else {
      ElMessage.error(data.error || '废止失败');
    }
  } catch (e) {
    if (e !== 'cancel') {
      ElMessage.error('废止失败: ' + e.message);
    }
  }
}

// 恢复生效
async function restoreRegulation() {
  try {
    await ElMessageBox.confirm(
      '确定要恢复该法规为生效状态吗？',
      '恢复生效',
      { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' }
    );

    const res = await fetch(`/api/knowledge/regulations/${currentDoc.value.id}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({ status: 'active', reason: '恢复生效' })
    });

    const data = await res.json();

    if (data.success) {
      ElMessage.success('法规已恢复生效');
      await fetchKnowledgeData();

      // 更新当前文档状态
      if (currentDoc.value) {
        currentDoc.value.status = 'active';
      }
    } else {
      ElMessage.error(data.error || '恢复失败');
    }
  } catch (e) {
    if (e !== 'cancel') {
      ElMessage.error('恢复失败: ' + e.message);
    }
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

const getCategoryType = (cat) => {
  const map = { '法律': 'success', '行政法规': 'success', '部门规章': 'primary', '地方性法规': 'warning', '内部制度': 'info' };
  return map[cat] || 'info';
};

// ========== 导出功能 ==========

const toggleRegulationSelection = (id) => {
  const index = selectedRegulations.value.indexOf(id);
  if (index > -1) {
    selectedRegulations.value.splice(index, 1);
  } else {
    selectedRegulations.value.push(id);
  }
};

const showExportDialog = () => {
  if (selectedRegulations.value.length === 0) {
    ElMessage.warning('请先选择要导出的法规');
    return;
  }
  exportDialogVisible.value = true;
};

const confirmExportRegulations = async () => {
  if (selectedRegulations.value.length === 0) {
    ElMessage.warning('请先选择要导出的法规');
    return;
  }

  exporting.value = true;
  try {
    const res = await fetch('/api/knowledge/export-regulations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({
        regulationIds: selectedRegulations.value,
        format: exportFormat.value
      })
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || '导出失败');
    }

    // 获取文件名
    const contentDisposition = res.headers.get('Content-Disposition');
    let filename = `regulations_export.${exportFormat.value === 'word' ? 'docx' : 'md'}`;
    if (contentDisposition) {
      const matches = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(contentDisposition);
      if (matches && matches[1]) {
        filename = decodeURIComponent(matches[1].replace(/['"]/g, ''));
      }
    }

    // 下载文件
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);

    ElMessage.success(`成功导出 ${selectedRegulations.value.length} 条法规`);
    exportDialogVisible.value = false;
    selectedRegulations.value = [];
  } catch (e) {
    ElMessage.error('导出失败: ' + e.message);
  } finally {
    exporting.value = false;
  }
};

onMounted(() => {
  fetchKnowledgeData();
  fetchInternalLevels();
  refreshKnowledgeOps();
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

.knowledge-ops-panel {
  background: white;
  border-radius: 12px;
  padding: 14px 16px;
  margin-bottom: 16px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.08);
}

.ops-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 12px;
}

.ops-title {
  font-size: 15px;
  font-weight: 700;
  color: #303133;
}

.ops-subtitle {
  margin-top: 4px;
  font-size: 12px;
  color: #909399;
  line-height: 1.5;
}

.ops-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.ops-stat-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(130px, 1fr));
  gap: 10px;
}

.ops-stat-item {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid #ebeef5;
  border-radius: 8px;
  background: #fafafa;
}

.ops-stat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 22px;
  font-size: 12px;
  color: #606266;
}

.ops-stat-head span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ops-stat-value {
  margin-top: 8px;
  font-size: 20px;
  line-height: 1.2;
  font-weight: 700;
  color: #303133;
}

.ops-stat-meta {
  margin-top: 6px;
  min-height: 32px;
  font-size: 12px;
  line-height: 1.4;
  color: #909399;
}

.build-audit-panel {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #ebeef5;
}

.audit-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.audit-title {
  font-size: 14px;
  font-weight: 700;
  color: #303133;
}

.audit-subtitle {
  margin-top: 3px;
  font-size: 12px;
  color: #909399;
}

.audit-body {
  margin-top: 10px;
}

.audit-score {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  background: #f4f4f5;
  color: #606266;
}

.audit-score.good {
  background: #f0f9eb;
  color: #529b2e;
}

.audit-score.partial {
  background: #fdf6ec;
  color: #b88230;
}

.audit-score.poor {
  background: #fef0f0;
  color: #c45656;
}

.audit-score strong {
  font-size: 20px;
}

.audit-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.audit-metrics span {
  padding: 4px 8px;
  border: 1px solid #ebeef5;
  border-radius: 999px;
  font-size: 12px;
  color: #606266;
  background: #ffffff;
}

.audit-query-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}

.audit-query-item {
  padding: 9px 10px;
  border: 1px solid #ebeef5;
  border-radius: 8px;
  background: #ffffff;
}

.audit-query-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #303133;
}

.audit-source-line {
  margin-top: 5px;
  font-size: 12px;
  color: #909399;
}

.audit-evidence {
  margin-top: 5px;
  font-size: 12px;
  color: #606266;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.retrieval-preview-panel {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #ebeef5;
}

.preview-query-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.preview-query-row :deep(.el-input) {
  max-width: 720px;
}

.preview-results {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}

.preview-summary {
  grid-column: 1 / -1;
  font-size: 12px;
  color: #909399;
}

.preview-result-item {
  padding: 9px 10px;
  border: 1px solid #ebeef5;
  border-radius: 8px;
  background: #ffffff;
}

.preview-result-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.preview-rank {
  flex-shrink: 0;
  font-size: 12px;
  color: #909399;
}

.preview-title {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  color: #303133;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-path {
  margin-top: 6px;
  font-size: 12px;
  color: #b88230;
}

.preview-text {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: #606266;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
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
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #ebeef5;
}

.tree-title {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.tree-title span {
  font-weight: 600;
  font-size: 14px;
  color: #303133;
}

.tree-title small {
  font-size: 11px;
  line-height: 1.35;
  color: #909399;
}

.tree-tools {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  width: 150px;
  flex-shrink: 0;
}

.tree-tools :deep(.el-input) {
  width: 150px;
}

.source-layer-alert {
  margin-bottom: 12px;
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

.doc-summary {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 8px;
  background: #f5f7fa;
  color: #606266;
  font-size: 13px;
  line-height: 1.7;
}

.doc-footer {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid #ebeef5;
}

.source-ref-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid #ebeef5;
}

.source-ref-title {
  width: 100%;
  font-size: 12px;
  font-weight: 600;
  color: #606266;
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

/* 版本管理样式 */
.doc-revision-notes {
  margin-top: 12px;
  padding: 8px 12px;
  background-color: #f4f4f5;
  border-radius: 4px;
  font-size: 13px;
  color: #606266;
}

.doc-revision-notes strong {
  color: #303133;
  margin-right: 8px;
}

@media (max-width: 1280px) {
  .ops-stat-grid {
    grid-template-columns: repeat(3, minmax(150px, 1fr));
  }
}

@media (max-width: 900px) {
  .knowledge-page {
    height: auto;
  }

  .page-header,
  .ops-heading,
  .knowledge-layout {
    flex-direction: column;
  }

  .ops-actions {
    justify-content: flex-start;
  }

  .ops-stat-grid {
    grid-template-columns: 1fr;
  }

  .preview-query-row {
    align-items: stretch;
    flex-direction: column;
  }

  .preview-query-row :deep(.el-input) {
    max-width: none;
  }

  .audit-query-list,
  .preview-results {
    grid-template-columns: 1fr;
  }

  .tree-panel {
    width: 100%;
  }
}
</style>
