<template>
  <div class="animated-flow-page">
    <div class="page-header">
      <h2>
        <el-icon><VideoPlay /></el-icon>
        采购流程动画演示
      </h2>
      <p class="header-desc">观看流程动画，了解每个部门的职责</p>
    </div>

    <!-- 动画控制 -->
    <div class="animation-controls">
      <el-button @click="playAnimation" :disabled="isPlaying">
        <el-icon><VideoPlay /></el-icon>
        {{ isPlaying ? '播放中...' : '播放动画' }}
      </el-button>
      <el-button @click="resetAnimation">
        <el-icon><RefreshLeft /></el-icon>
        重置
      </el-button>
      <el-select v-model="selectedCategory" style="width: 200px">
        <el-option label="公开招标 (≥200万)" value="open_tender" />
        <el-option label="竞争性谈判 (100-200万)" value="competitive_negotiation" />
        <el-option label="询价采购 (≤100万)" value="inquiry" />
        <el-option label="单一来源" value="single_source" />
      </el-select>
    </div>

    <!-- 流程动画区域 -->
    <div class="flow-animation-container">
      <svg class="flow-svg" viewBox="0 0 900 500">
        <!-- 连接线 -->
        <g class="flow-lines">
          <path 
            v-for="(line, index) in flowLines" 
            :key="'line-'+index"
            :d="line.path"
            class="flow-line"
            :class="{ active: currentStep > index }"
          />
        </g>

        <!-- 流程节点 -->
        <g class="flow-nodes">
          <g 
            v-for="(node, index) in flowNodes" 
            :key="'node-'+index"
            class="flow-node"
            :class="{ 
              active: currentStep >= index,
              current: currentStep === index
            }"
            :transform="`translate(${node.x}, ${node.y})`"
          >
            <!-- 节点背景 -->
            <circle r="35" class="node-circle" />
            <!-- 节点图标 -->
            <text y="5" class="node-icon">{{ node.icon }}</text>
            <!-- 节点名称 -->
            <text y="55" class="node-name">{{ node.name }}</text>
            <!-- 部门标签 -->
            <text y="70" class="node-dept">{{ node.dept }}</text>
          </g>
        </g>

        <!-- 移动的小人/圆点 -->
        <g class="flow-runner" v-if="isPlaying">
          <g :transform="`translate(${runnerX}, ${runnerY})`">
            <text font-size="24" class="runner-icon">🏃</text>
          </g>
        </g>
      </svg>

      <!-- 当前步骤说明 -->
      <transition name="fade">
        <div class="step-info" v-if="currentStep >= 0 && currentStep < flowNodes.length">
          <el-card class="info-card">
            <template #header>
              <div class="card-header">
                <span class="step-badge">第 {{ currentStep + 1 }} 步</span>
                <span class="step-title">{{ flowNodes[currentStep]?.name }}</span>
              </div>
            </template>
            <div class="step-content">
              <p><strong>负责部门：</strong>{{ flowNodes[currentStep]?.dept }}</p>
              <p><strong>说明：</strong>{{ flowNodes[currentStep]?.description }}</p>
              <p><strong>预计时长：</strong>{{ flowNodes[currentStep]?.duration }}天</p>
              <div class="step-action" v-if="currentStep < flowNodes.length - 1">
                <span class="arrow">➡️</span>
                下一步：{{ flowNodes[currentStep + 1]?.name }}
              </div>
            </div>
          </el-card>
        </div>
      </transition>
    </div>

    <!-- 底部状态 -->
    <div class="flow-status">
      <div class="status-item">
        <span class="status-label">当前状态：</span>
        <el-tag :type="isPlaying ? 'warning' : 'info'">
          {{ isPlaying ? '🔄 流程进行中' : '⏸️ 已暂停' }}
        </el-tag>
      </div>
      <div class="status-item">
        <span class="status-label">已完成：</span>
        <span class="status-value">{{ currentStep + 1 }} / {{ flowNodes.length }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { VideoPlay, RefreshLeft } from '@element-plus/icons-vue';
import api from '../api';

const isPlaying = ref(false);
const currentStep = ref(-1);
const selectedCategory = ref('open_tender');
const stepDuration = ref(1.5);
const flowNodesData = ref([]);  // 真实数据从API加载

// 部门→emoji映射
const getDeptIcon = (dept) => {
  if (!dept) return '📋';
  if (dept.includes('需求') || dept.includes('业务') || dept.includes('信息化')) return '💼';
  if (dept.includes('采购')) return '📦';
  if (dept.includes('供应商')) return '🏭';
  if (dept.includes('财务') || dept.includes('审计') || dept.includes('法务')) return '💰';
  if (dept.includes('领导') || dept.includes('分管')) return '👔';
  return '📋';
};

// 从API加载流程节点
const fetchFlowNodes = async (method) => {
  try {
    const res = await api.getProcesses({ method });
    if (res.data.success && res.data.data.length > 0) {
      // 将真实数据映射到动画节点格式
      const nodes = res.data.data.map((node, index) => ({
        name: node.name,
        icon: getDeptIcon(node.owner_dept),
        dept: node.owner_dept || '采购部门',
        description: node.description || '',
        duration: node.duration_days || 1,
        x: 80 + index * 120,
        y: 250
      }));
      flowNodesData.value = nodes;
    } else {
      // 无数据时使用空数组
      flowNodesData.value = [];
    }
  } catch (error) {
    console.error('加载流程节点失败:', error);
    flowNodesData.value = [];
  }
};

onMounted(() => {
  fetchFlowNodes(selectedCategory.value);
});

// 保留原来的静态数据作为fallback（当API无数据时）
const staticFlowNodesData = {
  open_tender: [
    { name: '采购需求提出', icon: '📝', dept: '需求部门', description: '需求部门提出采购需求，填写申请表', duration: 3, x: 80, y: 250 },
    { name: '采购计划编制', icon: '📋', dept: '采购部门', description: '采购部门编制采购计划', duration: 5, x: 200, y: 250 },
    { name: '采购方式审批', icon: '✅', dept: '采购部门', description: '确定采购方式（公开招标）', duration: 3, x: 320, y: 250 },
    { name: '招标文件编制', icon: '📃', dept: '采购部门', description: '编制招标文件', duration: 7, x: 440, y: 250 },
    { name: '招标公告发布', icon: '📢', dept: '采购部门', description: '发布招标公告', duration: 1, x: 560, y: 250 },
    { name: '供应商投标', icon: '📦', dept: '供应商', description: '供应商投递标书', duration: 20, x: 680, y: 250 },
    { name: '开标评标', icon: '🔍', dept: '采购部门', description: '组织开标评标', duration: 2, x: 800, y: 250 },
  ],
  competitive_negotiation: [
    { name: '采购需求提出', icon: '📝', dept: '需求部门', description: '需求部门提出采购需求', duration: 3, x: 80, y: 250 },
    { name: '采购计划编制', icon: '📋', dept: '采购部门', description: '采购部门编制计划', duration: 3, x: 220, y: 250 },
    { name: '采购方式审批', icon: '✅', dept: '采购部门', description: '确定竞争性谈判方式', duration: 2, x: 360, y: 250 },
    { name: '谈判文件编制', icon: '📃', dept: '采购部门', description: '编制谈判文件', duration: 5, x: 500, y: 250 },
    { name: '谈判公告发布', icon: '📢', dept: '采购部门', description: '发布谈判公告', duration: 1, x: 640, y: 250 },
    { name: '供应商响应', icon: '📦', dept: '供应商', description: '供应商提交响应文件', duration: 10, x: 780, y: 250 },
  ],
  inquiry: [
    { name: '采购需求提出', icon: '📝', dept: '需求部门', description: '需求部门提出采购需求', duration: 2, x: 120, y: 250 },
    { name: '采购计划审批', icon: '📋', dept: '采购部门', description: '采购计划审批', duration: 2, x: 280, y: 250 },
    { name: '询价邀请', icon: '📧', dept: '采购部门', description: '向供应商询价', duration: 2, x: 440, y: 250 },
    { name: '供应商报价', icon: '💰', dept: '供应商', description: '供应商提交报价', duration: 5, x: 600, y: 250 },
    { name: '比价评审', icon: '🔍', dept: '采购部门', description: '比价并确定供应商', duration: 2, x: 760, y: 250 },
  ],
  single_source: [
    { name: '采购需求提出', icon: '📝', dept: '需求部门', description: '提出采购需求', duration: 2, x: 120, y: 250 },
    { name: '单一来源论证', icon: '📊', dept: '采购部门', description: '论证单一来源合理性', duration: 5, x: 300, y: 250 },
    { name: '单一来源审批', icon: '✅', dept: '分管领导', description: '领导审批', duration: 3, x: 480, y: 250 },
    { name: '合同洽谈', icon: '🤝', dept: '采购部门', description: '洽谈合同条款', duration: 5, x: 660, y: 250 },
    { name: '合同签订', icon: '📄', dept: '采购部门', description: '签订采购合同', duration: 5, x: 820, y: 250 },
  ]
};

const flowNodes = computed(() => {
  // 优先使用API加载的真实数据，否则fallback到静态数据
  if (flowNodesData.value.length > 0) {
    return flowNodesData.value;
  }
  return staticFlowNodesData[selectedCategory.value] || [];
});

// 计算连接线
const flowLines = computed(() => {
  const nodes = flowNodes.value;
  const lines = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const from = nodes[i];
    const to = nodes[i + 1];
    // 画直线
    lines.push({
      path: `M ${from.x + 35} ${from.y} L ${to.x - 35} ${to.y}`
    });
  }
  return lines;
});

// 当前移动路径
const currentPath = computed(() => {
  if (currentStep.value < 0 || currentStep.value >= flowNodes.value.length - 1) {
    return '';
  }
  const from = flowNodes.value[currentStep.value];
  const to = flowNodes.value[currentStep.value + 1];
  return `M ${from.x + 35} ${from.y} L ${to.x - 35} ${to.y}`;
});

const runnerColor = computed(() => {
  const colors = ['#67c23a', '#409eff', '#e6a23c', '#f56c6c', '#909399'];
  return colors[currentStep.value % colors.length];
});

// 小人位置
const runnerX = ref(0);
const runnerY = ref(250);

const playAnimation = async () => {
  if (isPlaying.value) return;
  
  currentStep.value = -1;
  isPlaying.value = true;
  
  // 逐步播放
  const nodes = flowNodes.value;
  for (let i = 0; i < nodes.length - 1; i++) {
    currentStep.value = i;
    
    // 计算起点和终点
    const fromNode = nodes[i];
    const toNode = nodes[i + 1];
    const startX = fromNode.x + 35;
    const endX = toNode.x - 35;
    const y = fromNode.y;
    
    // 动画移动
    const duration = stepDuration.value * 1000;
    const startTime = Date.now();
    
    await new Promise(resolve => {
      const animate = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        
        runnerX.value = startX + (endX - startX) * progress;
        runnerY.value = y;
        
        if (progress < 1) {
          requestAnimationFrame(animate);
        } else {
          resolve();
        }
      };
      animate();
    });
    
    // 节点闪烁效果
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  currentStep.value = nodes.length - 1;
  runnerX.value = nodes[nodes.length - 1].x;
  isPlaying.value = false;
};

const resetAnimation = () => {
  isPlaying.value = false;
  currentStep.value = -1;
};

const onStepFinish = () => {
  // 单步动画完成后的处理
};

watch(selectedCategory, (newVal) => {
  resetAnimation();
  fetchFlowNodes(newVal);
});
</script>

<style scoped>
.animated-flow-page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

.page-header {
  margin-bottom: 20px;
}

.page-header h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 8px;
}

.header-desc {
  color: #909399;
  margin: 0;
}

.animation-controls {
  display: flex;
  gap: 12px;
  margin-bottom: 20px;
}

.flow-animation-container {
  position: relative;
  background: linear-gradient(135deg, #f5f7fa 0%, #e9ecf2 100%);
  border-radius: 16px;
  padding: 30px;
  margin-bottom: 20px;
}

.flow-svg {
  width: 100%;
  height: auto;
  min-height: 350px;
}

.flow-line {
  fill: none;
  stroke: #dcdfe6;
  stroke-width: 3;
  stroke-dasharray: 8 4;
  transition: stroke 0.3s;
}

.flow-line.active {
  stroke: #409eff;
  stroke-dashoffset: 0;
}

.flow-node {
  cursor: pointer;
  transition: transform 0.3s;
}

.flow-node:hover {
  transform: scale(1.05);
}

.node-circle {
  fill: #fff;
  stroke: #dcdfe6;
  stroke-width: 3;
  transition: all 0.3s;
}

.flow-node.active .node-circle {
  fill: #ecf5ff;
  stroke: #409eff;
}

.flow-node.current .node-circle {
  fill: #f0f9ff;
  stroke: #409eff;
  stroke-width: 4;
  filter: drop-shadow(0 0 10px rgba(64, 158, 255, 0.5));
}

.node-icon {
  font-size: 20px;
  text-anchor: middle;
  dominant-baseline: middle;
}

.node-name {
  font-size: 12px;
  font-weight: 600;
  text-anchor: middle;
  fill: #303133;
}

.node-dept {
  font-size: 10px;
  text-anchor: middle;
  fill: #909399;
}

.runner-icon {
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.3));
  animation: runnerBounce 0.5s ease-in-out infinite;
}

@keyframes runnerBounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-5px); }
}

.step-info {
  position: absolute;
  bottom: 20px;
  right: 20px;
  width: 300px;
}

.info-card {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.card-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.step-badge {
  background: #409eff;
  color: white;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
}

.step-title {
  font-weight: 600;
  font-size: 16px;
}

.step-content p {
  margin: 8px 0;
  font-size: 14px;
  color: #606266;
}

.step-action {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed #dcdfe6;
  font-size: 13px;
  color: #409eff;
}

.arrow {
  margin-right: 8px;
}

.flow-status {
  display: flex;
  justify-content: space-between;
  padding: 16px 20px;
  background: white;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.status-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-label {
  color: #909399;
  font-size: 14px;
}

.status-value {
  font-weight: 600;
  color: #303133;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
