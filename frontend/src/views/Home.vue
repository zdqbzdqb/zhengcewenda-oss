<template>
  <div class="home-page">
    <!-- 顶部横幅 -->
    <div class="hero-banner">
      <div class="hero-content">
        <h2 class="hero-title">🏢 采购流程政策指导系统</h2>
        <p class="hero-desc">帮您快速找到适用的采购流程和所需资料</p>
      </div>
      <div class="hero-actions">
        <el-button type="primary" @click="$router.push('/qa')">
          <el-icon><ChatDotRound /></el-icon>
          有问题？智能问答
        </el-button>
      </div>
    </div>

    <!-- 第一步：选择采购类型 -->
    <div class="guide-section">
      <div class="guide-header">
        <div class="step-badge">第一步</div>
        <h2>📦 我要采购什么？</h2>
        <p class="guide-desc">点击下方卡片，选择您要采购的内容类型</p>
        <div v-if="isAdmin" class="admin-actions">
          <el-button size="small" :type="editMode ? 'warning' : 'primary'" @click="toggleEditMode">
            <el-icon><Edit /></el-icon>
            {{ editMode ? '退出编辑' : '编辑类型' }}
          </el-button>
          <el-button v-if="editMode" size="small" type="success" @click="openAddType">
            <el-icon><Plus /></el-icon>
            新增类型
          </el-button>
        </div>
      </div>
      
      <div class="type-grid">
        <div 
          v-for="type in procurementTypes" 
          :key="type.id"
          class="type-card"
          :class="{ selected: selectedType === type.id, 'admin-editable': editMode }"
          @click="editMode ? openEditType(type) : selectType(type.id)"
          @keydown.enter="editMode ? openEditType(type) : selectType(type.id)"
          tabindex="0"
          role="button"
          :aria-pressed="selectedType === type.id"
        >
          <div class="type-icon">{{ type.icon }}</div>
          <div class="type-name">{{ type.name }}</div>
          <div class="type-scope">{{ type.scope }}</div>
          <div v-if="editMode" class="edit-overlay" @click.stop>
            <el-button size="small" @click="openEditType(type)">
              <el-icon><Edit /></el-icon>
            </el-button>
            <el-button size="small" type="danger" @click="deleteType(type)">
              <el-icon><Delete /></el-icon>
            </el-button>
          </div>
          <div class="selected-check" v-else-if="selectedType === type.id">
            <el-icon><Check /></el-icon>
          </div>
        </div>
      </div>
    </div>

    <!-- 第二步：预算金额（选中类型后展开） -->
    <transition name="budget">
      <div class="guide-section" v-show="showBudgetStep" ref="budgetSectionRef">
        <div class="guide-header">
          <div class="step-badge">第二步</div>
          <h2>💰 您的预算是多少？</h2>
          <p class="guide-desc">根据您的预算，系统自动推荐合适的采购方式</p>
          <div v-if="isAdmin" class="admin-actions">
            <el-button size="small" :type="editMode ? 'warning' : 'primary'" @click="toggleEditMode">
              <el-icon><Edit /></el-icon>
              {{ editMode ? '退出编辑' : '编辑方式' }}
            </el-button>
            <el-button v-if="editMode" size="small" type="success" @click="openAddMethod">
              <el-icon><Plus /></el-icon>
              新增方式
            </el-button>
          </div>
        </div>
        
        <div class="budget-grid">
          <div 
            v-for="method in availableMethods" 
            :key="method.id"
            class="budget-card"
            :class="{ 'admin-editable': editMode }"
            @click="editMode ? openEditMethod(procurementMethods.find(m => m.code === method.category)) : goToProcess(method.category)"
            @keydown.enter="editMode ? openEditMethod(procurementMethods.find(m => m.code === method.category)) : goToProcess(method.category)"
            tabindex="0"
            role="button"
          >
            <div v-if="editMode" class="edit-overlay" @click.stop>
              <el-button size="small" @click="openEditMethod(procurementMethods.find(m => m.code === method.category))">
                <el-icon><Edit /></el-icon>
              </el-button>
              <el-button size="small" type="danger" @click="deleteMethod(procurementMethods.find(m => m.code === method.category))">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
            <div class="budget-amount" v-else>{{ method.amount }}</div>
            <div class="budget-name">{{ method.name }}</div>
            <div class="budget-arrow">
              <el-icon><Right /></el-icon>
              查看流程
            </div>
          </div>
        </div>
      </div>
    </transition>

    <!-- 快捷入口（不依赖选择） -->
    <div class="quick-section">
      <div class="section-header">
        <h3>🚀 快速入口</h3>
      </div>
      <div class="quick-grid">
        <div class="quick-card" @click="$router.push('/process')">
          <div class="quick-icon quick-icon-blue">
            <el-icon :size="28"><Share /></el-icon>
          </div>
          <div class="quick-info">
            <h4>查看流程图</h4>
            <p>4种采购方式完整流程</p>
          </div>
        </div>
        <div class="quick-card" @click="$router.push('/qa')">
          <div class="quick-icon quick-icon-blue">
            <el-icon :size="28"><ChatDotRound /></el-icon>
          </div>
          <div class="quick-info">
            <h4>智能问答</h4>
            <p>AI解答政策疑问</p>
          </div>
        </div>
        <div class="quick-card" @click="$router.push('/knowledge')">
          <div class="quick-icon quick-icon-blue">
            <el-icon :size="28"><Folder /></el-icon>
          </div>
          <div class="quick-info">
            <h4>知识库</h4>
            <p>内部制度文档</p>
          </div>
        </div>
        <div class="quick-card" @click="$router.push('/animated-flow')">
          <div class="quick-icon quick-icon-blue">
            <el-icon :size="28"><VideoPlay /></el-icon>
          </div>
          <div class="quick-info">
            <h4>动画演示</h4>
            <p>可视化流程演示</p>
          </div>
        </div>
      </div>
    </div>

    <!-- 帮助提示 -->
    <div class="help-section">
      <el-alert
        title="不确定选什么？"
        type="info"
        :closable="false"
        show-icon
      >
        <template #default>
          点击上方"智能问答"，描述您的采购需求，AI帮您推荐合适的流程
        </template>
      </el-alert>
    </div>

    <!-- 采购类型编辑对话框 -->
    <el-dialog v-model="showTypeDialog" :title="editingType ? '编辑采购类型' : '新增采购类型'" width="500px">
      <el-form :model="typeForm" label-width="80px">
        <el-form-item label="类型ID" v-if="!editingType">
          <el-input v-model="typeForm.id" placeholder="如: goods, service" />
        </el-form-item>
        <el-form-item label="类型名称">
          <el-input v-model="typeForm.name" placeholder="如: 物资采购" />
        </el-form-item>
        <el-form-item label="图标">
          <el-input v-model="typeForm.icon" placeholder="📦" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="typeForm.scope" type="textarea" :rows="3" placeholder="适用范围说明" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showTypeDialog = false">取消</el-button>
        <el-button type="primary" @click="saveType">保存</el-button>
      </template>
    </el-dialog>

    <!-- 采购方式编辑对话框 -->
    <el-dialog v-model="showMethodDialog" :title="editingMethod ? '编辑采购方式' : '新增采购方式'" width="600px">
      <el-form :model="methodForm" label-width="100px">
        <el-form-item label="方式编码" v-if="!editingMethod">
          <el-input v-model="methodForm.code" placeholder="如: open_tender, inquiry" />
        </el-form-item>
        <el-form-item label="方式名称">
          <el-input v-model="methodForm.name" placeholder="如: 公开招标" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="methodForm.description" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="金额阈值">
          <div class="threshold-grid">
            <div v-for="type in procurementTypes" :key="type.id" class="threshold-item">
              <span class="threshold-label">{{ type.name }}</span>
              <el-input v-model="methodForm.amount_threshold[type.id]" placeholder="如: ≥200万" size="small" />
            </div>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showMethodDialog = false">取消</el-button>
        <el-button type="primary" @click="saveMethod">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { Share, ChatDotRound, Folder, VideoPlay, Right, Check, Edit, Plus, Delete } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import api from '../api';

const router = useRouter();
const selectedType = ref('');
const showBudgetStep = ref(false);
const budgetSectionRef = ref(null);

// 登录状态
const isLoggedIn = ref(false);
const isAdmin = ref(false);
const editMode = ref(false);

// 采购类型数据
const procurementTypes = ref([]);
// 原始采购方式数据
const procurementMethods = ref([]);
// 按类型映射的方式（含金额）
const methodsByType = ref({});

// 编辑对话框
const showTypeDialog = ref(false);
const showMethodDialog = ref(false);
const editingType = ref(null);
const editingMethod = ref(null);
const typeForm = ref({ id: '', name: '', icon: '📦', description: '', scope: '' });
const methodForm = ref({ id: '', name: '', code: '', description: '', amount_threshold: {} });

// 金额区间条件映射
const methodConditions = {
  goods:     { open_bidding:'≥200万', invited_bidding:'≥200万', competitive_negotiation:'100-200万', inquiry:'≤100万', single_source:'特殊情形' },
  service:   { open_bidding:'≥100万', invited_bidding:'≥100万', competitive_negotiation:'50-100万', inquiry:'≤50万', single_source:'特殊情形' },
  engineering:{ open_bidding:'≥60万',  invited_bidding:'≥60万',  competitive_negotiation:'30-60万',  inquiry:'≤30万',  single_source:'特殊情形' },
  it:        { open_bidding:'≥100万', invited_bidding:'≥100万', competitive_negotiation:'100-200万', inquiry:'≤100万', single_source:'特殊情形' },
  office:    { open_bidding:'≥20万',  invited_bidding:'≥20万',  competitive_negotiation:'10-20万',  inquiry:'≤10万',  single_source:'特殊情形' }
};

// 检查登录状态
const checkLogin = () => {
  const userStr = localStorage.getItem('user');
  if (userStr) {
    try {
      const user = JSON.parse(userStr);
      isLoggedIn.value = true;
      isAdmin.value = user.role === 'admin';
    } catch {
      isLoggedIn.value = false;
      isAdmin.value = false;
    }
  }
};

// 加载采购数据
const loadProcurementData = async () => {
  try {
    const res = await fetch('/api/procurement/matrix');
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const data = await res.json();
    if (data.success) {
      procurementTypes.value = data.data.types.map(t => ({
        id: t.id,
        name: t.name,
        icon: t.icon || '📋',
        scope: t.description || ''
      }));
      procurementMethods.value = data.data.methods || [];
      const typeMap = {};
      data.data.types.forEach(t => {
        typeMap[t.id] = (data.data.methods || []).map(m => ({
          id: m.id || m.code,
          amount: m.amount_threshold?.[t.id] || (methodConditions[t.id] || {})[m.code] || '',
          name: m.name,
          category: m.code
        }));
      });
      methodsByType.value = typeMap;
    }
  } catch (e) {
    console.error('加载采购数据失败:', e.message);
  }
};

onMounted(async () => {
  checkLogin();
  await loadProcurementData();
  window.addEventListener('storage', checkLogin);
});

const availableMethods = computed(() => {
  return methodsByType.value[selectedType.value] || [];
});

const selectType = async (typeId) => {
  selectedType.value = typeId;
  
  // 获取选中的类型名称
  const typeName = procurementTypes.value.find(t => t.id === typeId)?.name || '';
  
  // 显示Toast提示
  ElMessage({
    message: `已选择【${typeName}】，请继续选择预算金额`,
    type: 'success',
    duration: 3000,
    showClose: true
  });
  
  // 展开第二步预算区域
  showBudgetStep.value = true;
  
  // 滚动到预算区域
  await nextTick();
  if (budgetSectionRef.value) {
    budgetSectionRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

const goToProcess = (category) => {
  router.push(`/process?category=${category}&type=${selectedType.value}`);
};

// ==================== 管理员编辑功能 ====================

// 切换编辑模式
const toggleEditMode = () => {
  editMode.value = !editMode.value;
  ElMessage.success(editMode.value ? '已进入编辑模式' : '已退出编辑模式');
};

// 采购类型 CRUD
const openAddType = () => {
  editingType.value = null;
  typeForm.value = { id: '', name: '', icon: '📦', description: '', scope: '' };
  showTypeDialog.value = true;
};

const openEditType = (type) => {
  editingType.value = type;
  typeForm.value = { ...type };
  showTypeDialog.value = true;
};

const saveType = async () => {
  if (!typeForm.value.name || !typeForm.value.id) {
    ElMessage.warning('请填写类型ID和名称');
    return;
  }
  try {
    if (editingType.value) {
      await api.updateProcurementType(editingType.value.id, {
        name: typeForm.value.name,
        icon: typeForm.value.icon,
        description: typeForm.value.scope,
        sort_order: editingType.value.id.charCodeAt(0)
      });
      ElMessage.success('采购类型已更新');
    } else {
      await api.createProcurementType({
        id: typeForm.value.id,
        name: typeForm.value.name,
        icon: typeForm.value.icon,
        description: typeForm.value.scope,
        sort_order: typeForm.value.id.charCodeAt(0)
      });
      ElMessage.success('采购类型已添加');
    }
    showTypeDialog.value = false;
    await loadProcurementData();
  } catch (e) {
    ElMessage.error('保存失败: ' + (e.response?.data?.error || e.message));
  }
};

const deleteType = async (type) => {
  try {
    await ElMessageBox.confirm(`确定删除采购类型「${type.name}」吗？`, '确认删除', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning'
    });
    await api.deleteProcurementType(type.id);
    ElMessage.success('采购类型已删除');
    if (selectedType.value === type.id) {
      selectedType.value = '';
      showBudgetStep.value = false;
    }
    await loadProcurementData();
  } catch (e) {
    if (e !== 'cancel') {
      ElMessage.error('删除失败: ' + (e.response?.data?.error || e.message));
    }
  }
};

// 采购方式 CRUD
const openAddMethod = () => {
  editingMethod.value = null;
  methodForm.value = { id: '', name: '', code: '', description: '', amount_threshold: {} };
  showMethodDialog.value = true;
};

const openEditMethod = (method) => {
  editingMethod.value = method;
  methodForm.value = {
    id: method.id,
    name: method.name,
    code: method.code,
    description: method.description || '',
    amount_threshold: method.amount_threshold || {}
  };
  showMethodDialog.value = true;
};

const saveMethod = async () => {
  if (!methodForm.value.name || !methodForm.value.code) {
    ElMessage.warning('请填写方式编码和名称');
    return;
  }
  try {
    if (editingMethod.value) {
      await api.updateProcurementMethod(editingMethod.value.id, {
        name: methodForm.value.name,
        code: methodForm.value.code,
        description: methodForm.value.description,
        amount_threshold: methodForm.value.amount_threshold
      });
      ElMessage.success('采购方式已更新');
    } else {
      await api.createProcurementMethod({
        name: methodForm.value.name,
        code: methodForm.value.code,
        description: methodForm.value.description,
        amount_threshold: methodForm.value.amount_threshold,
        sort_order: procurementMethods.value.length + 1
      });
      ElMessage.success('采购方式已添加');
    }
    showMethodDialog.value = false;
    await loadProcurementData();
  } catch (e) {
    ElMessage.error('保存失败: ' + (e.response?.data?.error || e.message));
  }
};

const deleteMethod = async (method) => {
  try {
    await ElMessageBox.confirm(`确定删除采购方式「${method.name}」吗？`, '确认删除', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning'
    });
    await api.deleteProcurementMethod(method.id);
    ElMessage.success('采购方式已删除');
    await loadProcurementData();
  } catch (e) {
    if (e !== 'cancel') {
      ElMessage.error('删除失败: ' + (e.response?.data?.error || e.message));
    }
  }
};

// 编辑金额阈值
const editAmount = (methodCode) => {
  if (!methodForm.value.amount_threshold[methodCode]) {
    methodForm.value.amount_threshold[methodCode] = '';
  }
};
</script>

<style scoped>
.home-page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

/* 顶部横幅 */
.hero-banner {
  background: linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%);
  border-radius: 16px;
  padding: 30px 40px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30px;
  color: white;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.05) inset,
              0px 8px 24px rgba(0, 0, 0, 0.15),
              0px 16px 40px rgba(0, 0, 0, 0.1);
  position: relative;
  overflow: hidden;
}

.hero-banner::before {
  content: '';
  position: absolute;
  top: -50%;
  right: -20%;
  width: 500px;
  height: 500px;
  background: radial-gradient(circle, rgba(102, 126, 234, 0.15) 0%, transparent 70%);
  pointer-events: none;
}

.hero-title {
  font-size: 24px;
  font-weight: 700;
  margin: 0 0 8px;
  letter-spacing: -0.02em;
  position: relative;
  z-index: 1;
}

.hero-desc {
  font-size: 14px;
  opacity: 0.9;
  margin: 0;
  position: relative;
  z-index: 1;
}

/* 引导区域 */
.guide-section {
  background: white;
  border-radius: 16px;
  padding: 30px;
  margin-bottom: 24px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 2px 8px rgba(0, 0, 0, 0.06),
              0px 4px 16px rgba(0, 0, 0, 0.03);
}

.guide-header {
  text-align: center;
  margin-bottom: 24px;
}

.step-badge {
  display: inline-block;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  padding: 4px 12px;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 12px;
}

.guide-header h2 {
  margin: 0 0 8px;
  font-size: 22px;
  color: #1f2937;
  letter-spacing: -0.02em;
}

.guide-header .admin-actions {
  margin-top: 12px;
  display: flex;
  gap: 8px;
  justify-content: center;
}

.guide-desc {
  color: #6b7280;
  margin: 0;
  font-size: 14px;
}

/* 采购类型卡片 */
.type-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.type-card {
  background: #f9fafb;
  border-radius: 12px;
  padding: 24px 16px;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  border: 2px solid transparent;
  position: relative;
}

.type-card:hover {
  background: #f3f4f6;
  border-color: #d1d5db;
  transform: translateY(-2px);
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.15),
              0px 4px 12px rgba(0, 0, 0, 0.08);
}

.type-card:focus {
  outline: 2px solid #409eff;
  outline-offset: 2px;
}

.type-card.selected {
  background: white;
  border-color: #667eea;
  box-shadow: 0 0 0 2px rgba(102, 126, 234, 0.25),
              0px 4px 12px rgba(102, 126, 234, 0.15);
}

.type-card.selected .type-name {
  color: #667eea;
}

.type-card.admin-editable {
  border: 2px dashed #d1d5db;
  background: #f9fafb;
}

.type-card.admin-editable:hover {
  border-color: #667eea;
  background: #f3f4f6;
}

.edit-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(255, 255, 255, 0.95);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 12px;
  z-index: 10;
}

.selected-check {
  position: absolute;
  top: 8px;
  right: 8px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  border-radius: 50%;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
}

.type-icon {
  font-size: 40px;
  margin-bottom: 12px;
}

.type-name {
  font-size: 16px;
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 8px;
  letter-spacing: -0.01em;
}

.type-scope {
  font-size: 12px;
  color: #6b7280;
}

/* 预算卡片 */
.budget-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.budget-card {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-radius: 12px;
  padding: 20px;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  color: white;
  position: relative;
  overflow: hidden;
}

.budget-card::before {
  content: '';
  position: absolute;
  top: -50%;
  right: -30%;
  width: 200px;
  height: 200px;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.1) 0%, transparent 70%);
  pointer-events: none;
}

.budget-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.2),
              0px 8px 20px rgba(102, 126, 234, 0.3),
              0px 12px 32px rgba(0, 0, 0, 0.15);
}

.budget-amount {
  font-size: 18px;
  font-weight: 700;
  margin-bottom: 8px;
}

.budget-name {
  font-size: 14px;
  opacity: 0.9;
  margin-bottom: 12px;
}

.budget-arrow {
  font-size: 12px;
  opacity: 0.8;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

/* 快速入口 */
.quick-section {
  background: white;
  border-radius: 16px;
  padding: 24px;
  margin-bottom: 24px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 2px 8px rgba(0, 0, 0, 0.06),
              0px 4px 16px rgba(0, 0, 0, 0.03);
}

.section-header h3 {
  margin: 0 0 16px;
  font-size: 18px;
  color: #1f2937;
  letter-spacing: -0.02em;
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.quick-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  background: #f9fafb;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 1px 2px rgba(0, 0, 0, 0.05);
}

.quick-card:hover {
  background: white;
  transform: translateY(-2px);
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.15),
              0px 4px 12px rgba(0, 0, 0, 0.08),
              0px 8px 24px rgba(0, 0, 0, 0.04);
}

.quick-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  flex-shrink: 0;
  box-shadow: 0px 2px 4px rgba(0, 0, 0, 0.1);
}

/* 统一品牌色 - 紫色系 */
.quick-icon-blue {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

.quick-info h4 {
  margin: 0 0 4px;
  font-size: 14px;
  color: #1f2937;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.quick-info p {
  margin: 0;
  font-size: 12px;
  color: #6b7280;
}

/* 帮助提示 */
.help-section {
  margin-top: 24px;
}

/* 预算区域展开动画 */
.budget-enter-active,
.budget-leave-active {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;
}

.budget-enter-from,
.budget-leave-to {
  opacity: 0;
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  margin-bottom: 0;
}

.budget-enter-to,
.budget-leave-from {
  opacity: 1;
  max-height: 500px;
}

/* 优化间距节奏 */
.type-grid {
  gap: 20px;
}

.budget-grid {
  gap: 20px;
}

.quick-grid {
  gap: 20px;
}

/* 编辑对话框样式 */
.threshold-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

.threshold-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.threshold-label {
  font-size: 13px;
  color: #6b7280;
  min-width: 60px;
}

@media (max-width: 768px) {
  .type-grid,
  .budget-grid,
  .quick-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }
  
  .hero-banner {
    flex-direction: column;
    text-align: center;
    gap: 16px;
  }
  
  .guide-section {
    padding: 20px;
  }
}
</style>
