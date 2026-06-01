<template>
  <div class="conflict-page">
    <div class="page-header">
      <h2>
        <el-icon><Warning /></el-icon>
        法规冲突审查
      </h2>
      <p>检测法规库中的冲突项，人工确认优先级决策</p>
    </div>

    <!-- 冲突统计 -->
    <el-row :gutter="20" style="margin-bottom: 24px;">
      <el-col :span="6">
        <el-card class="stat-card pending">
          <div class="stat-icon"><el-icon><Warning /></el-icon></div>
          <div class="stat-value">{{ stats.pending }}</div>
          <div class="stat-label">待处理冲突</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card class="stat-card resolved">
          <div class="stat-icon resolved"><el-icon><CircleCheck /></el-icon></div>
          <div class="stat-value">{{ stats.resolved }}</div>
          <div class="stat-label">已解决</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-col :span="12">
          <el-card class="stat-card">
            <div class="stat-value" style="font-size: 24px;">{{ hierarchyStats.laws }}</div>
            <div class="stat-label">国家法律</div>
          </el-card>
        </el-col>
      </el-col>
      <el-col :span="6">
        <el-card class="stat-card">
          <div class="stat-value" style="font-size: 24px;">{{ hierarchyStats.internal }}</div>
          <div class="stat-label">内部制度</div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 冲突列表 -->
    <el-card>
      <template #header>
        <div class="card-header">
          <span>冲突列表</span>
          <el-radio-group v-model="filterStatus" size="default">
            <el-radio-button value="pending">待处理</el-radio-button>
            <el-radio-button value="resolved">已解决</el-radio-button>
            <el-radio-button value="all">全部</el-radio-button>
          </el-radio-group>
        </div>
      </template>

      <div v-if="loading" style="text-align: center; padding: 40px;">
        <el-icon class="is-loading" size="32"><Loading /></el-icon>
      </div>

      <div v-else-if="conflicts.length === 0" style="text-align: center; padding: 60px; color: #909399;">
        <el-icon size="48"><CircleCheck /></el-icon>
        <p style="margin-top: 16px;">暂无冲突项，法规库运行正常 ✅</p>
      </div>

      <div v-else class="conflict-list">
        <el-card 
          v-for="conflict in conflicts" 
          :key="conflict.id" 
          class="conflict-item"
          :class="{ resolved: conflict.resolution_status === 'resolved' }"
        >
          <div class="conflict-header">
            <div class="conflict-type">
              <el-tag :type="getConflictTypeTag(conflict.conflict_type)" size="small">
                {{ conflict.conflict_type }}
              </el-tag>
              <span class="conflict-date">{{ formatDate(conflict.created_at) }}</span>
            </div>
            <div class="conflict-status">
              <el-tag v-if="conflict.resolution_status === 'pending'" type="warning">待处理</el-tag>
              <el-tag v-else type="success">已解决</el-tag>
            </div>
          </div>

          <div class="conflict-desc">{{ conflict.conflict_description }}</div>

          <!-- 冲突双方 -->
          <div class="conflict-sides">
            <div class="side side-a">
              <div class="side-header">
                <el-tag type="info" size="small">A</el-tag>
                <span class="side-title">{{ conflict.regulation_a_title || conflict.regulation_a_id }}</span>
                <el-tag v-if="conflict.hierarchy_a" size="small" type="info">{{ conflict.hierarchy_a }}</el-tag>
              </div>
              <div class="side-clause">{{ conflict.conflict_clause_a || '(未提取条款)' }}</div>
            </div>
            
            <div class="side-vs">VS</div>
            
            <div class="side side-b">
              <div class="side-header">
                <el-tag type="warning" size="small">B</el-tag>
                <span class="side-title">{{ conflict.regulation_b_title || conflict.regulation_b_id }}</span>
                <el-tag v-if="conflict.hierarchy_b" size="small" type="warning">{{ conflict.hierarchy_b }}</el-tag>
              </div>
              <div class="side-clause">{{ conflict.conflict_clause_b || '(未提取条款)' }}</div>
            </div>
          </div>

          <!-- 解决建议 & 决策 -->
          <div v-if="conflict.resolution_status === 'pending'" class="conflict-actions">
            <div class="suggestion-box" v-if="conflict.winner_suggestion">
              <el-icon><Lightning /></el-icon>
              <span>{{ conflict.winner_suggestion }}</span>
              <el-button size="small" type="primary" plain @click="applySuggestion(conflict)">
                采纳建议
              </el-button>
            </div>

            <div class="manual-decision">
              <div class="decision-label">或手动决策：</div>
              <div class="decision-buttons">
                <el-button size="small" @click="showDecisionDialog(conflict, 'a')">
                  采用 A 方
                </el-button>
                <el-button size="small" @click="showDecisionDialog(conflict, 'b')">
                  采用 B 方
                </el-button>
                <el-button size="small" type="danger" @click="showDecisionDialog(conflict, 'supersede')">
                  标记为已替代
                </el-button>
              </div>
            </div>
          </div>

          <!-- 已解决显示 -->
          <div v-else class="resolved-info">
            <el-icon><CircleCheck /></el-icon>
            <span>{{ conflict.resolution_note }}</span>
            <span class="resolved-date">{{ formatDate(conflict.resolved_at) }}</span>
          </div>
        </el-card>
      </div>
    </el-card>

    <!-- 决策对话框 -->
    <el-dialog v-model="decisionDialogVisible" title="人工决策" width="500px">
      <el-form>
        <el-form-item label="冲突ID">
          <el-input :value="currentConflict?.id" disabled />
        </el-form-item>
        <el-form-item label="决策说明">
          <el-input 
            v-model="decisionNote" 
            type="textarea" 
            :rows="3"
            placeholder="请输入决策理由..."
          />
        </el-form-item>
        <el-form-item label="采用方">
          <el-radio-group v-model="decisionWinner">
            <el-radio value="a">采用 A 方</el-radio>
            <el-radio value="b">采用 B 方</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="decisionDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitDecision">确认决策</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Warning, CircleCheck, Lightning, Loading } from '@element-plus/icons-vue';
import api from '../api';

const loading = ref(false);
const conflicts = ref([]);
const filterStatus = ref('pending');
const stats = reactive({ pending: 0, resolved: 0 });
const hierarchyStats = reactive({ laws: 0, internal: 0 });

// 决策相关
const decisionDialogVisible = ref(false);
const currentConflict = ref(null);
const decisionWinner = ref('a');
const decisionNote = ref('');

const getConflictTypeTag = (type) => {
  const map = {
    '金额门槛': 'danger',
    '时间要求': 'warning', 
    '主体资格': 'info',
    '审批权限': 'primary',
    '公示要求': 'success'
  };
  return map[type] || 'info';
};

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleString('zh-CN');
};

const loadConflicts = async () => {
  loading.value = true;
  try {
    const res = await api.getConflicts();
    if (res.data.success) {
      // 过滤状态
      const all = res.data.data || [];
      conflicts.value = filterStatus.value === 'all' 
        ? all 
        : all.filter(c => c.resolution_status === filterStatus.value);
      
      stats.pending = all.filter(c => c.resolution_status === 'pending').length;
      stats.resolved = all.filter(c => c.resolution_status === 'resolved').length;
      
      // 统计层级
      const hierarchies = all.map(c => c.hierarchy_a).filter(Boolean);
      hierarchyStats.laws = hierarchies.filter(h => h === '国家法律').length;
      hierarchyStats.internal = hierarchies.filter(h => h === '内部制度').length;
      
      // 加载每条的解决建议
      for (const c of conflicts.value) {
        if (c.resolution_status === 'pending') {
          try {
            const sug = await api.getConflictSuggestion(c.id);
            if (sug.data.success) {
              c.winner_suggestion = sug.data.data.suggestion;
              c.winner_id = sug.data.data.winner_id;
            }
          } catch (e) {}
        }
      }
    }
  } catch (e) {
    ElMessage.error('加载冲突列表失败');
  } finally {
    loading.value = false;
  }
};

const applySuggestion = async (conflict) => {
  try {
    await api.resolveConflict(conflict.id, {
      note: conflict.winner_suggestion
    }, 'admin');
    ElMessage.success('已采纳建议');
    loadConflicts();
  } catch (e) {
    ElMessage.error('操作失败');
  }
};

const showDecisionDialog = (conflict, winner) => {
  currentConflict.value = conflict;
  decisionWinner.value = winner;
  decisionNote.value = '';
  decisionDialogVisible.value = true;
};

const submitDecision = async () => {
  if (!decisionNote.value.trim()) {
    return ElMessage.warning('请输入决策说明');
  }
  
  try {
    const winnerTitle = decisionWinner.value === 'a' 
      ? currentConflict.value.regulation_a_title
      : currentConflict.value.regulation_b_title;
    
    await api.resolveConflict(currentConflict.value.id, {
      note: `人工决策：采用${decisionWinner.value.toUpperCase()}方（${winnerTitle}）${decisionNote.value}`
    }, 'admin');
    
    ElMessage.success('决策已保存');
    decisionDialogVisible.value = false;
    loadConflicts();
  } catch (e) {
    ElMessage.error('操作失败');
  }
};

onMounted(loadConflicts);
</script>

<style scoped>
.conflict-page { padding: 20px; }

.page-header h2 {
  display: flex; align-items: center; gap: 10px;
  margin: 0 0 8px; font-size: 24px;
}

.page-header p { margin: 0; color: #909399; }

.stat-card {
  text-align: center;
  border-radius: 16px;
}

.stat-icon {
  width: 48px; height: 48px;
  background: linear-gradient(135deg, #f56c6c, #e6a23c);
  border-radius: 12px;
  display: flex; align-items: center; justify-content: center;
  margin: 0 auto 12px;
  color: white; font-size: 24px;
}

.stat-card .stat-icon.resolved {
  background: linear-gradient(135deg, #67c23a, #85ce61);
}

.stat-value {
  font-size: 36px; font-weight: 700;
  background: linear-gradient(135deg, #409eff, #3375e6);
  -webkit-background-clip: text; -webkit-text-fill-color: transparent;
}

.stat-label { color: #909399; font-size: 14px; margin-top: 4px; }

.card-header { display: flex; justify-content: space-between; align-items: center; }

.conflict-list { display: flex; flex-direction: column; gap: 16px; }

.conflict-item {
  border-radius: 12px;
  border-left: 4px solid #e6a23c;
}

.conflict-item.resolved { border-left-color: #67c23a; }

.conflict-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 12px;
}

.conflict-type { display: flex; align-items: center; gap: 10px; }

.conflict-date { color: #909399; font-size: 12px; }

.conflict-desc { 
  background: #f5f7fa; border-radius: 8px; 
  padding: 12px 16px; margin-bottom: 16px;
  font-size: 14px; color: #606266;
  line-height: 1.6;
}

.conflict-sides {
  display: grid; grid-template-columns: 1fr auto 1fr; gap: 16px;
  align-items: start;
}

.side { background: #f9f9f9; border-radius: 10px; padding: 14px; }

.side-header { 
  display: flex; align-items: center; gap: 8px; 
  margin-bottom: 10px; font-size: 13px;
}

.side-title { font-weight: 600; color: #303133; }

.side-clause {
  font-size: 12px; color: #606266; line-height: 1.6;
  white-space: pre-wrap;
}

.side-vs {
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; color: #909399; font-size: 18px;
  padding-top: 40px;
}

.conflict-actions { margin-top: 16px; }

.suggestion-box {
  display: flex; align-items: center; gap: 10px;
  background: #ecf5ff; border-radius: 10px;
  padding: 12px 16px; margin-bottom: 12px;
  font-size: 14px; color: #409eff;
}

.suggestion-box .el-button { margin-left: auto; }

.manual-decision { display: flex; align-items: center; gap: 12px; }

.decision-label { color: #909399; font-size: 13px; white-space: nowrap; }

.decision-buttons { display: flex; gap: 8px; flex-wrap: wrap; }

.resolved-info {
  display: flex; align-items: center; gap: 10px;
  color: #67c23a; font-size: 14px; margin-top: 12px;
}

.resolved-date { color: #909399; font-size: 12px; margin-left: auto; }
</style>
