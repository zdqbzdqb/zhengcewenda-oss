import axios from 'axios';
import { ElMessage } from 'element-plus';

const API_BASE = import.meta.env.PROD
  ? '/api'
  : '/api';

// 创建 axios 实例
const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// 请求拦截器 - 自动添加认证头
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// 响应拦截器 - 统一错误处理
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token 过期或无效，清除并跳转登录
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    } else if (error.response?.status === 403) {
      const errorMsg = error.response?.data?.error || '权限不足';
      if (errorMsg.includes('令牌') || errorMsg.includes('认证')) {
        // Token 问题导致的403，清除并跳转登录
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      } else {
        ElMessage.error(errorMsg);
      }
    } else if (error.response?.status >= 500) {
      ElMessage.error('服务器内部错误，请稍后重试');
    } else if (!error.response) {
      ElMessage.error('网络连接失败，请检查网络');
    }
    return Promise.reject(error);
  }
);

const api = {
  // 认证相关
  login(username, password) {
    return apiClient.post('/auth/login', { username, password });
  },
  getMe() {
    return apiClient.get('/auth/me');
  },

  // 问答相关
  initRAG() {
    return apiClient.post('/qa/init');
  },

  searchDocuments(query, options = {}) {
    return apiClient.get('/qa/search', { params: { q: query, ...options } });
  },

  askQuestion(question, context = {}) {
    return apiClient.post('/qa/ask', { question, context });
  },

  askEnhanced(question, context = {}) {
    // 问答接口需要更长的超时时间（3分钟）
    return apiClient.post('/knowledge/qa/ask-enhanced', { question, context }, {
      timeout: 180000
    });
  },

  /**
   * 流式问答（SSE）
   * @param {string} question
   * @param {object} callbacks - { onStatus, onClauses, onToken, onDone, onError }
   * @returns {Promise<AbortController>} 返回 controller 用于取消
   */
  askStream(question, callbacks = {}, context = {}) {
    const { onStatus, onClauses, onToken, onDone, onError } = callbacks;
    const controller = new AbortController();

    const API_BASE = import.meta.env.PROD ? '/api' : '/api';

    fetch(`${API_BASE}/knowledge/qa/ask-stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, context }),
      signal: controller.signal
    }).then(async (response) => {
      if (!response.ok) {
        const err = await response.text();
        onError?.(`服务器错误: ${err}`);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;

          try {
            const event = JSON.parse(trimmed.slice(6));

            switch (event.type) {
              case 'status':
                onStatus?.(event.message);
                break;
              case 'clauses':
                onClauses?.(event.count, event.clauses || []);
                break;
              case 'stream_start':
                // 开始接收 token，可以清除状态提示
                break;
              case 'token':
                onToken?.(event.content);
                break;
              case 'done':
                onDone?.(event.sources || [], event.relatedQuestions || [], event.analysis || null, event.sessionId || null, event.clarificationState || null);
                break;
              case 'error':
                onError?.(event.message);
                break;
            }
          } catch (e) {
            // 跳过解析失败的行
          }
        }
      }
    }).catch((err) => {
      if (err.name === 'AbortError') return; // 用户取消
      onError?.(err.message || '网络请求失败');
    });

    return controller;
  },

  // 文档相关
  getDocuments() {
    return apiClient.get('/documents');
  },

  uploadDocument(file, title, category) {
    const formData = new FormData();
    formData.append('document', file);
    if (title) formData.append('title', title);
    if (category) formData.append('category', category);
    return apiClient.post('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  },

  // 知识库相关
  uploadKnowledgeFiles(files, category = '内部制度') {
    const formData = new FormData();
    files.forEach(f => formData.append('documents', f));
    formData.append('category', category);
    return apiClient.post('/knowledge/documents/batch-upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  },

  getKnowledgeDocuments() {
    return apiClient.get('/knowledge/documents');
  },

  deleteKnowledgeDocument(id) {
    return apiClient.delete(`/knowledge/documents/${id}`);
  },

  getKnowledgeStats() {
    return apiClient.get('/knowledge/stats');
  },

  clearAllData(payload = {}) {
    const body = typeof payload === 'string'
      ? { password: payload }
      : { confirm: 'CLEAR_KNOWLEDGE_BASE', ...payload };
    return apiClient.post('/knowledge/clear-all', body);
  },

  // BM25索引管理
  refreshBM25Index() {
    return apiClient.post('/knowledge/admin/refresh-index');
  },

  getBM25IndexStatus() {
    return apiClient.get('/knowledge/admin/index-status');
  },

  rebuildKnowledgeEmbeddings(options = {}) {
    return apiClient.post('/knowledge/admin/rebuild-embeddings', options, {
      timeout: 300000
    });
  },

  rebuildPolicyGraph() {
    return apiClient.post('/knowledge/admin/rebuild-graph', {}, {
      timeout: 300000
    });
  },

  rebuildKnowledgeRetrievalIndexes(options = {}) {
    return apiClient.post('/knowledge/admin/rebuild-retrieval-indexes', options, {
      timeout: 300000
    });
  },

  getKnowledgeMaintenanceStatus() {
    return apiClient.get('/knowledge/admin/maintenance-status');
  },

  auditKnowledgeBuild(options = {}) {
    return apiClient.post('/knowledge/admin/build-audit', options, {
      timeout: 180000
    });
  },

  previewKnowledgeRetrieval(query, options = {}) {
    return apiClient.post('/knowledge/admin/retrieval-preview', {
      query,
      ...options
    });
  },

  // 优先级 & 冲突检测
  getHierarchyLevels() {
    return apiClient.get('/priority/hierarchy');
  },

  getRegulationsByPriority(category) {
    return apiClient.get('/priority/regulations', { params: { category } });
  },

  updateRegulationsPriority(updates) {
    return apiClient.put('/priority/regulations/priority', { updates });
  },

  uploadWithPriority(data) {
    return apiClient.post('/priority/documents/upload-with-priority', data);
  },

  getConflicts() {
    return apiClient.get('/priority/conflicts');
  },

  resolveConflict(id, resolution, resolved_by) {
    return apiClient.post(`/priority/conflicts/${id}/resolve`, { resolution, resolved_by });
  },

  getConflictSuggestion(id) {
    return apiClient.get(`/priority/conflicts/${id}/suggestion`);
  },

  // 链路生成
  generateFlow(data) {
    return apiClient.post('/priority/flow/generate', data);
  },

  getFlowTasks(status) {
    return apiClient.get('/priority/flow/tasks', { params: { status } });
  },

  // 审计日志
  getAuditLogs(params) {
    return apiClient.get('/admin/audit-logs', { params });
  },

  getAuditLogDetail(id) {
    return apiClient.get(`/admin/audit-logs/${id}`);
  },

  exportAuditLogs(params) {
    return apiClient.get('/admin/audit-logs/export/csv', {
      params,
      responseType: 'blob'
    });
  },

  getAuditStats(days = 7) {
    return apiClient.get('/admin/audit-logs/stats/summary', { params: { days } });
  },

  applyFlowTask(taskId, reviewed_by, review_note) {
    return apiClient.post(`/priority/flow/tasks/${taskId}/apply`, { reviewed_by, review_note });
  },

  rejectFlowTask(taskId) {
    return apiClient.post(`/priority/flow/tasks/${taskId}/reject`);
  },

  // 语义搜索（用于获取风险提示）
  searchKnowledge(q, nResults = 3) {
    return apiClient.get('/qa/search', { params: { q, nResults } });
  },

  // 健康检查
  checkAdminPassword(password) {
    return apiClient.post('/settings/check-password', { password });
  },

  healthCheck() {
    return apiClient.get('/health');
  },

  // 采购类型相关
  getProcurementMatrix() {
    return apiClient.get('/procurement/matrix');
  },

  getProcurementTypes() {
    return apiClient.get('/procurement/types');
  },

  createProcurementType(data) {
    return apiClient.post('/procurement/types', data);
  },

  updateProcurementType(id, data) {
    return apiClient.put(`/procurement/types/${id}`, data);
  },

  deleteProcurementType(id) {
    return apiClient.delete(`/procurement/types/${id}`);
  },

  getProcurementMethods() {
    return apiClient.get('/procurement/methods');
  },

  createProcurementMethod(data) {
    return apiClient.post('/procurement/methods', data);
  },

  updateProcurementMethod(id, data) {
    return apiClient.put(`/procurement/methods/${id}`, data);
  },

  deleteProcurementMethod(id) {
    return apiClient.delete(`/procurement/methods/${id}`);
  },

  // 流程相关
  getProcesses() {
    return apiClient.get('/processes/nodes');
  },

  getProcessNode(id) {
    return apiClient.get(`/processes/${id}`);
  },

  createProcess(data) {
    return apiClient.post('/processes', data);
  },

  updateProcess(id, data) {
    return apiClient.put(`/processes/${id}`, data);
  },

  updateNodeDetails(id, data) {
    return apiClient.put(`/processes/${id}/details`, data);
  },

  deleteNode(id) {
    return apiClient.delete(`/processes/${id}`);
  },

  // 采购类型详情（供 ProcurementType.vue 使用）
  getProcurementType(id) {
    return apiClient.get(`/procurement/types/${id}`);
  },

  // 问答历史记录
  getQAHistory(params) {
    return apiClient.get('/knowledge/qa/history', { params });
  },

  getQAStats() {
    return apiClient.get('/knowledge/qa/history/stats');
  },

  deleteQAHistory(id) {
    return apiClient.delete(`/knowledge/qa/history/${id}`);
  },

  batchDeleteQAHistory(beforeDate) {
    return apiClient.delete('/knowledge/qa/history', { data: { beforeDate } });
  },

  // ========== 法规版本管理 ==========

  // 创建修订版本
  reviseRegulation(id, data) {
    return apiClient.post(`/knowledge/regulations/${id}/revise`, data);
  },

  // 查看版本历史
  getRegulationHistory(id) {
    return apiClient.get(`/knowledge/regulations/${id}/history`);
  },

  // 更新法规状态
  updateRegulationStatus(id, status, reason) {
    return apiClient.put(`/knowledge/regulations/${id}/status`, { status, reason });
  },

  // ========== 审计日志管理 ==========

  // 查询审计日志
  getAuditLogs(params) {
    return apiClient.get('/admin/audit-logs', { params });
  },

  // 获取单条审计日志详情
  getAuditLogDetail(id) {
    return apiClient.get(`/admin/audit-logs/${id}`);
  },

  // 导出审计日志为CSV
  exportAuditLogs(params) {
    return apiClient.get('/admin/audit-logs/export/csv', {
      params,
      responseType: 'blob'
    });
  },

  // 获取审计日志统计信息
  getAuditLogStats(days = 7) {
    return apiClient.get('/admin/audit-logs/stats/summary', { params: { days } });
  },

  // ========== 密码管理 ==========

  // 修改密码（需要旧密码）
  changePassword(oldPassword, newPassword) {
    return apiClient.post('/auth/change-password', { oldPassword, newPassword });
  },

  // 重置密码（管理员功能，不需要旧密码）
  resetPassword(targetUserId, newPassword, forceChange = false) {
    return apiClient.post('/auth/reset-password', { targetUserId, newPassword, forceChange });
  },

  // 获取搜索建议
  getSearchSuggestions(query, limit = 10) {
    return apiClient.get('/knowledge/search-suggestions', {
      params: { q: query, limit }
    });
  },

  // ========== 导出功能 ==========

  // 导出法规（Word/Markdown）
  exportRegulations(regulationIds, format = 'word') {
    return apiClient.post('/knowledge/export-regulations',
      { regulationIds, format },
      { responseType: 'blob' }
    );
  },

  // 导出问答历史（Excel/CSV）
  exportQAHistory(startDate, endDate, format = 'csv') {
    return apiClient.post('/knowledge/export-qa-history',
      { startDate, endDate, format },
      { responseType: 'blob' }
    );
  }
};

export { apiClient };
export default api;
