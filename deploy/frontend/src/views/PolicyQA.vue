<template>
  <div class="qa-page">
    <div class="page-header">
      <div class="header-content">
        <h2>
          <el-icon><ChatDotRound /></el-icon>
          智能政策问答
        </h2>
        <p>基于法规库和您的内部制度，智能解答采购相关问题</p>
      </div>
    </div>

    <div class="qa-container">
      <div class="chat-section">
        <div class="chat-messages" ref="chatContainer">
          <div class="welcome-message" v-if="messages.length === 0">
            <div class="welcome-icon">
              <BotAvatar :state="idle" />
            </div>
            <h3>您好！我是采购政策智能助手</h3>
            <p>我可以帮您解答：</p>
            <div class="welcome-features">
              <div class="feature-item">
                <el-icon color="#67c23a"><CircleCheck /></el-icon>
                <span>政府采购流程问题</span>
              </div>
              <div class="feature-item">
                <el-icon color="#67c23a"><CircleCheck /></el-icon>
                <span>所需资料清单查询</span>
              </div>
              <div class="feature-item">
                <el-icon color="#67c23a"><CircleCheck /></el-icon>
                <span>政策法规解读</span>
              </div>
              <div class="feature-item">
                <el-icon color="#67c23a"><CircleCheck /></el-icon>
                <span>办理时限和步骤</span>
              </div>
            </div>
            <div class="quick-questions">
              <span>试试这样问：</span>
              <el-tag 
                v-for="q in quickQuestions" 
                :key="q"
                class="quick-tag"
                @click="askQuick(q)"
              >
                {{ q }}
              </el-tag>
            </div>
          </div>

          <div v-if="initialLoading" class="skeleton-wrapper">
            <div class="skeleton-avatar"></div>
            <div class="skeleton-bubbles">
              <div class="skeleton-bubble skeleton-bubble-lg"></div>
              <div class="skeleton-bubble skeleton-bubble-md"></div>
              <div class="skeleton-bubble skeleton-bubble-sm"></div>
            </div>
          </div>

          <div
            v-for="(msg, index) in messages"
            :key="index"
            class="message-item"
            :class="msg.role"
          >
            <div class="message-avatar">
              <BotAvatar v-if="msg.role === 'assistant'" :state="msg === currentAssistantMsg ? botState : 'idle'" />
              <UserAvatar v-else />
            </div>
            <div class="message-bubble">
              <div class="message-text" v-html="formatMessage(msg.content)"></div>

              <div class="message-sources" v-if="msg.sources?.length">
                <div class="sources-header">
                  <el-icon><Document /></el-icon>
                  参考来源 ({{ msg.sources.length }})
                </div>
                <div class="sources-list">
                  <div
                    v-for="source in msg.sources"
                    :key="source.id || source.title"
                    class="source-item"
                  >
                    <div class="source-title">
                      <el-tag :type="getSourceTag(source.category)" size="small">
                        {{ source.category || '法规' }}
                      </el-tag>
                      <span>{{ source.title }}</span>
                    </div>
                    <div class="source-relevance">
                      <el-progress
                        :percentage="Math.round(source.relevance * 100)"
                        :stroke-width="4"
                        :show-text="false"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div v-if="loading" class="message-item assistant">
            <div class="message-avatar">
              <BotAvatar :state="botState" />
            </div>
            <div class="message-bubble loading">
              <div class="loading-content">
                <div class="typing-dots">
                  <span></span><span></span><span></span>
                </div>
                <div class="loading-text">{{ loadingMessage }}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="input-section">
          <div class="input-wrapper">
            <el-input
              v-model="question"
              placeholder="输入您的问题..."
              @keyup.enter="sendQuestion"
              :disabled="loading"
              size="large"
              class="question-input"
            >
              <template #append>
                <el-button @click="sendQuestion" :loading="loading" class="send-btn">
                  <el-icon><Position /></el-icon>
                </el-button>
              </template>
            </el-input>
          </div>
          <div class="input-hint">
            <span>问题越具体，回答越准确</span>
            <span>|</span>
            <span>支持法规和内部制度检索</span>
          </div>
        </div>
      </div>

      <div class="info-sidebar">
        <el-card class="stat-card">
          <div class="stat-header">
            <el-icon><DataAnalysis /></el-icon>
            <span>问答统计</span>
          </div>
          <div class="stat-grid">
            <div class="stat-item">
              <div class="stat-value">{{ totalQuestions }}</div>
              <div class="stat-label">累计问答</div>
            </div>
            <div class="stat-item">
              <div class="stat-value">{{ avgResponseTime }}s</div>
              <div class="stat-label">平均响应</div>
            </div>
          </div>
        </el-card>

        <el-card class="source-card">
          <div class="stat-header">
            <el-icon><Document /></el-icon>
            <span>数据来源</span>
          </div>
          <div class="source-stats">
            <div class="source-item">
              <div class="source-icon laws">
                <el-icon><Scale /></el-icon>
              </div>
              <div class="source-info">
                <span class="source-count">{{ stats.national || 0 }}</span>
                <span class="source-label">国家法规</span>
              </div>
            </div>
            <div class="source-item" v-if="stats.internal_1">
              <div class="source-icon internal">
                <el-icon><Folder /></el-icon>
              </div>
              <div class="source-info">
                <span class="source-count">{{ stats.internal_1 }}</span>
                <span class="source-label">内部一级</span>
              </div>
            </div>
            <div class="source-item" v-if="stats.internal_2">
              <div class="source-icon internal">
                <el-icon><Folder /></el-icon>
              </div>
              <div class="source-info">
                <span class="source-count">{{ stats.internal_2 }}</span>
                <span class="source-label">内部二级</span>
              </div>
            </div>
            <div class="source-item" v-if="stats.internal_3">
              <div class="source-icon internal">
                <el-icon><Folder /></el-icon>
              </div>
              <div class="source-info">
                <span class="source-count">{{ stats.internal_3 }}</span>
                <span class="source-label">内部三级</span>
              </div>
            </div>
            <div class="source-item" v-if="stats.internal_4">
              <div class="source-icon internal">
                <el-icon><Folder /></el-icon>
              </div>
              <div class="source-info">
                <span class="source-count">{{ stats.internal_4 }}</span>
                <span class="source-label">内部四级</span>
              </div>
            </div>
            <div class="source-item" v-if="stats.internal_other">
              <div class="source-icon internal">
                <el-icon><Folder /></el-icon>
              </div>
              <div class="source-info">
                <span class="source-count">{{ stats.internal_other }}</span>
                <span class="source-label">内部其他</span>
              </div>
            </div>
          </div>
        </el-card>

        <el-card class="tips-card">
          <div class="stat-header">
            <el-icon><InfoFilled /></el-icon>
            <span>使用提示</span>
          </div>
          <ul class="tips-list">
            <li>可输入流程、资料、法规相关问题</li>
            <li>问题越具体，回答越准确</li>
            <li>系统会给出参考来源，请核实</li>
            <li>支持检索您上传的内部制度</li>
          </ul>
        </el-card>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, nextTick, h } from 'vue';
import {
  ChatDotRound, Position, Document, DataAnalysis,
  CircleCheck, User, Folder, InfoFilled, Reading
} from '@element-plus/icons-vue';
import api from '../api';
import MarkdownIt from 'markdown-it';

// ========== Bot Avatar SVG Component ==========
const BotAvatar = {
  props: { state: { type: String, default: 'idle' } },
  render() {
    const stateClass = 'bot-avatar-svg state-' + this.state;
    return h('svg', {
      viewBox: '0 0 100 100',
      class: stateClass,
      xmlns: 'http://www.w3.org/2000/svg'
    }, [
      h('defs', {}, [
        h('linearGradient', { id: 'botGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, [
          h('stop', { offset: '0%', 'stop-color': '#06b6d4' }),
          h('stop', { offset: '100%', 'stop-color': '#6366f1' })
        ]),
        h('filter', { id: 'botGlow' }, [
          h('feGaussianBlur', { stdDeviation: '3', result: 'blur' }),
          h('feMerge', {}, [
            h('feMergeNode', { in: 'blur' }),
            h('feMergeNode', { in: 'SourceGraphic' })
          ])
        ])
      ]),
      h('line', { x1: '50', y1: '28', x2: '50', y2: '16', stroke: 'url(#botGrad)', 'stroke-width': '2.5', 'stroke-linecap': 'round', class: 'antenna' }),
      h('circle', { cx: '50', cy: '14', r: '4', fill: '#06b6d4', class: 'antenna-tip' }),
      h('rect', { x: '22', y: '28', width: '56', height: '52', rx: '14', ry: '14', fill: 'url(#botGrad)', filter: 'url(#botGlow)', class: 'bot-body' }),
      h('circle', { cx: '38', cy: '48', r: '6', fill: 'white', class: 'eye' }),
      h('circle', { cx: '62', cy: '48', r: '6', fill: 'white', class: 'eye' }),
      h('circle', { cx: '40', cy: '48', r: '3', fill: '#1e293b', class: 'pupil' }),
      h('circle', { cx: '64', cy: '48', r: '3', fill: '#1e293b', class: 'pupil' }),
      h('rect', { x: '38', y: '60', width: '24', height: '6', rx: '3', fill: 'rgba(255,255,255,0.8)', class: 'mouth' })
    ]);
  }
};

// ========== User Avatar SVG Component ==========
const UserAvatar = {
  render() {
    return h('svg', {
      viewBox: '0 0 100 100',
      class: 'user-avatar-svg',
      xmlns: 'http://www.w3.org/2000/svg'
    }, [
      h('defs', {}, [
        h('linearGradient', { id: 'userGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, [
          h('stop', { offset: '0%', 'stop-color': '#f59e0b' }),
          h('stop', { offset: '100%', 'stop-color': '#ef4444' })
        ])
      ]),
      h('circle', { cx: '50', cy: '50', r: '46', fill: 'url(#userGrad)' }),
      h('circle', { cx: '50', cy: '36', r: '16', fill: 'white' }),
      h('ellipse', { cx: '50', cy: '76', rx: '28', ry: '20', fill: 'white' }),
      h('circle', { cx: '50', cy: '36', r: '14', fill: '#f59e0b' }),
      h('ellipse', { cx: '50', cy: '76', rx: '26', ry: '18', fill: '#f59e0b' })
    ]);
  }
};

// 初始化 Markdown 解析器（禁用HTML，防止XSS）
const md = new MarkdownIt({
  html: false,
  xhtmlOut: true,
  breaks: true,
  linkify: true,
  typographer: false
});

// 配置 linkify 打开链接时添加安全属性
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const hrefIndex = token.attrIndex('href');
  if (hrefIndex >= 0) {
    const href = token.attrs[hrefIndex][1];
    // 只允许 http/https 链接
    if (!href.match(/^https?:\/\//i)) {
      token.attrs[hrefIndex][1] = '#';
    }
  }
  token.attrPush(['target', '_blank']);
  token.attrPush(['rel', 'noopener noreferrer']);
  return self.renderToken(tokens, idx, options);
};

const question = ref('');
const messages = ref([]);
const loading = ref(false);
const initialLoading = ref(true);
const chatContainer = ref(null);
const internalCount = ref(0);
const lawsCount = ref(0);  // 法规数量，从API动态获取
const stats = ref({
  national: 0,
  internal_1: 0,
  internal_2: 0,
  internal_3: 0,
  internal_4: 0,
  internal_other: 0,
  total: 0
});

const quickQuestions = [
  '采购申请需要哪些材料？',
  '部门审批要多久？',
  '10万元以上需要哪些流程？',
  '招标公告怎么发布？'
];

const totalQuestions = ref(0);
const avgResponseTime = ref(0);
const loadingStartTime = ref(0);

// 等待提示语数组（适合党政机关使用场景）
const loadingMessages = [
  '正在检索政策法规库...',
  '正在分析相关法规条款...',
  '正在整理参考答案...',
  '正在核对法规优先级...',
  '正在生成回答内容...',
  '正在核实法规冲突信息...',
  '正在整理参考来源...',
  '即将完成，请稍候...'
];

// 根据等待时间动态显示提示语
const loadingMessage = computed(() => {
  const elapsed = Date.now() - loadingStartTime.value;
  const seconds = Math.floor(elapsed / 1000);
  const index = Math.min(Math.floor(seconds / 3), loadingMessages.length - 1);
  return loadingMessages[index];
});

// ========== Bot State Management ==========
// States: 'idle' | 'thinking' | 'speaking'
const botState = ref('idle');
let stateInterval = null;

const currentAssistantMsg = computed(() => {
  const assistants = messages.value.filter(m => m.role === 'assistant');
  return assistants.length > 0 ? assistants[assistants.length - 1] : null;
});

function setBotState(state) {
  botState.value = state;
}

function startBotStateAnimation(isLoading) {
  if (stateInterval) clearInterval(stateInterval);
  
  if (isLoading) {
    // Rapid eye blink animation during thinking
    stateInterval = setInterval(() => {
      const el = document.querySelector('.bot-avatar-svg.state-thinking .pupil');
      if (el) {
        const allPupils = document.querySelectorAll('.bot-avatar-svg.state-thinking .pupil');
        allPupils.forEach(p => {
          p.setAttribute('r', Math.random() > 0.5 ? '1' : '3');
        });
      }
    }, 200);
    setBotState('thinking');
  } else {
    setBotState('idle');
  }
}

function startSpeakingAnimation() {
  if (stateInterval) clearInterval(stateInterval);
  // Mouth opening/closing animation
  stateInterval = setInterval(() => {
    const mouths = document.querySelectorAll('.bot-avatar-svg.state-speaking .mouth');
    mouths.forEach(m => {
      const h = Math.random() > 0.5 ? 10 : 6;
      m.setAttribute('height', h);
      m.setAttribute('y', h === 10 ? 58 : 60);
    });
  }, 300);
  setBotState('speaking');
}

function stopBotAnimation() {
  if (stateInterval) {
    clearInterval(stateInterval);
    stateInterval = null;
  }
  // Reset mouth
  setTimeout(() => {
    const mouths = document.querySelectorAll('.bot-avatar-svg .mouth');
    mouths.forEach(m => {
      m.setAttribute('height', '6');
      m.setAttribute('y', '60');
    });
    const pupils = document.querySelectorAll('.bot-avatar-svg .pupil');
    pupils.forEach(p => p.setAttribute('r', '3'));
  }, 100);
}

const askQuick = (q) => {
  question.value = q;
  sendQuestion();
};

const sendQuestion = async () => {
  if (!question.value.trim() || loading.value) return;

  const userQuestion = question.value.trim();
  question.value = '';

  messages.value.push({ role: 'user', content: userQuestion });
  loading.value = true;
  loadingStartTime.value = Date.now();
  startBotStateAnimation(true);

  const startTime = Date.now();

  // 创建占位消息（流式输出逐渐填充）
  const streamMsg = reactive({ role: 'assistant', content: '', sources: [] });
  messages.value.push(streamMsg);

  let hasFirstToken = false;

  api.askStream(userQuestion, {
    onStatus(msg) {
      // 更新状态提示（在第一个 token 前显示）
      if (!hasFirstToken) {
        streamMsg.content = `⏳ ${msg}`;
      }
    },
    onClauses(count, clauses) {
      if (!hasFirstToken) {
        streamMsg.content = `⏳ 已找到 ${count} 条相关条款，正在生成回答…`;
      }
    },
    onToken(token) {
      if (!hasFirstToken) {
        hasFirstToken = true;
        streamMsg.content = token;  // 第一个 token，清除状态提示
      } else {
        streamMsg.content += token; // 持续追加
      }
      scrollToBottom();
    },
    onDone(sources) {
      streamMsg.sources = sources;
      loading.value = false;
      stopBotAnimation();
      startSpeakingAnimation();

      totalQuestions.value++;
      const responseTime = (Date.now() - startTime) / 1000;
      avgResponseTime.value = ((avgResponseTime.value * (totalQuestions.value - 1) + responseTime) / totalQuestions.value).toFixed(1);

      scrollToBottom();
      setTimeout(() => {
        stopBotAnimation();
        setBotState('idle');
      }, 2000);
    },
    onError(errorMsg) {
      if (!hasFirstToken) {
        streamMsg.content = `抱歉，暂时无法获取回答。\n\n> ⚠️ ${errorMsg}`;
      } else {
        streamMsg.content += `\n\n> ⚠️ ${errorMsg}`;
      }
      loading.value = false;
      stopBotAnimation();
      scrollToBottom();
      setTimeout(() => {
        stopBotAnimation();
        setBotState('idle');
      }, 2000);
    }
  });
};

const formatMessage = (content) => {
  if (!content) return '';
  // 使用 markdown-it 渲染完整的 Markdown 语法
  return md.render(content);
};

const getSourceTag = (cat) => {
  const map = { '内部制度': 'warning', '法律': 'success', '行政法规': 'success', '部门规章': 'primary' };
  return map[cat] || 'info';
};

const scrollToBottom = () => {
  nextTick(() => {
    if (chatContainer.value) {
      chatContainer.value.scrollTop = chatContainer.value.scrollHeight;
    }
  });
};

onMounted(async () => {
  // 动态加载数据来源统计
  try {
    const [statsRes, welcomeRes] = await Promise.all([
      api.getKnowledgeStats(),
      Promise.resolve(null)
    ]);

    // 设置统计数据
    if (statsRes?.data?.success) {
      Object.assign(stats.value, statsRes.data.data);
      lawsCount.value = statsRes.data.data.national || 0;
      internalCount.value = (statsRes.data.data.internal_1 || 0) + 
                            (statsRes.data.data.internal_2 || 0) + 
                            (statsRes.data.data.internal_3 || 0) + 
                            (statsRes.data.data.internal_4 || 0);
    }
  } catch (e) {
    // 静默处理统计加载失败
  }

  // 欢迎消息（在 initialLoading 变为 false 之前加入，避免闪烁）
  messages.value.push({
    role: 'assistant',
    content: `您好！我是采购流程政策指导助手。

我可以帮您解答：
• 采购流程相关问题
• 所需资料清单
• 政策法规查询
• 办理时限和步骤

请输入您的问题，我会尽力为您解答。`
  });

  initialLoading.value = false;
});
</script>

<style scoped>
.qa-page {
  max-width: 1400px;
  margin: 0 auto;
}

.page-header {
  margin-bottom: 30px;
}

.header-content h2 {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 0 8px;
  font-size: 28px;
  color: #1f2937;
  letter-spacing: -0.02em;
}

.header-content p {
  margin: 0;
  color: #6b7280;
}

.qa-container {
  display: flex;
  gap: 30px;
  height: calc(100dvh - 200px);
}

.chat-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.chat-messages {
  flex: 1;
  overflow-y: auto;
  background: white;
  border-radius: 20px;
  padding: 30px;
  margin-bottom: 20px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 4px 12px rgba(0, 0, 0, 0.06),
              0px 8px 24px rgba(0, 0, 0, 0.03);
}

.welcome-message {
  text-align: center;
  padding: 40px 20px;
}

.welcome-icon {
  width: 100px;
  height: 100px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 24px;
  animation: pulse 2s infinite;
  box-shadow: 0px 4px 12px rgba(102, 126, 234, 0.3);
  overflow: hidden;
}

.welcome-icon svg {
  width: 72px;
  height: 72px;
}

@keyframes pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.05); }
}

/* ========== SVG Avatar Animations ========== */
.message-avatar {
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  overflow: hidden;
}

.message-avatar svg {
  width: 100%;
  height: 100%;
}

/* Bot Avatar - Idle State */
.bot-avatar-svg {
  width: 44px;
  height: 44px;
  animation: botFloat 3s ease-in-out infinite;
}

.bot-avatar-svg.state-thinking {
  animation: botThink 0.8s ease-in-out infinite;
}

.bot-avatar-svg.state-speaking {
  animation: botSpeak 0.6s ease-in-out infinite;
}

.bot-avatar-svg .bot-body {
  transition: fill 0.3s;
}

.bot-avatar-svg.state-thinking .bot-body {
  fill: url(#botGrad);
  filter: url(#botGlow);
}

.bot-avatar-svg.state-speaking .bot-body {
  fill: url(#botGrad);
  filter: url(#botGlow);
}

.bot-avatar-svg.state-thinking .eye {
  animation: eyeBlink 1.5s ease-in-out infinite;
}

.bot-avatar-svg.state-thinking .pupil {
  animation: pupilMove 0.8s ease-in-out infinite;
}

.bot-avatar-svg.state-thinking .antenna-tip {
  animation: antennaGlow 0.4s ease-in-out infinite;
}

.bot-avatar-svg.state-speaking .mouth {
  animation: mouthMove 0.3s ease-in-out infinite;
}

.bot-avatar-svg.state-speaking .antenna-tip {
  animation: antennaPulse 0.6s ease-in-out infinite;
}

@keyframes botFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2px); }
}

@keyframes botThink {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  25% { transform: translateY(-3px) rotate(-3deg); }
  75% { transform: translateY(-3px) rotate(3deg); }
}

@keyframes botSpeak {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-1px) scale(1.03); }
}

@keyframes eyeBlink {
  0%, 40%, 60%, 100% { r: 6; }
  50% { r: 3; }
}

@keyframes pupilMove {
  0%, 50%, 100% { cx: 40; }
  25% { cx: 38; }
  75% { cx: 42; }
}

@keyframes antennaGlow {
  0%, 100% { fill: #06b6d4; r: 4; }
  50% { fill: #6366f1; r: 5; }
}

@keyframes antennaPulse {
  0%, 100% { fill: #06b6d4; r: 4; }
  50% { fill: #10b981; r: 5; }
}

@keyframes mouthMove {
  0%, 100% { height: 6; y: 60; }
  50% { height: 10; y: 58; }
}

/* User Avatar */
.user-avatar-svg {
  width: 44px;
  height: 44px;
  animation: userGlow 2s ease-in-out infinite;
}

@keyframes userGlow {
  0%, 100% { filter: drop-shadow(0 0 0 transparent); }
  50% { filter: drop-shadow(0 0 4px rgba(245, 158, 11, 0.3)); }
}

.welcome-message h3 {
  font-size: 24px;
  margin-bottom: 12px;
  color: #1f2937;
  letter-spacing: -0.02em;
}

.welcome-message p {
  color: #6b7280;
  margin-bottom: 24px;
}

.welcome-features {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  max-width: 400px;
  margin: 0 auto 30px;
}

.feature-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  background: #f9fafb;
  border-radius: 10px;
  font-size: 14px;
  color: #374151;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.04);
}

.feature-item:hover {
  background: white;
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.12),
              0px 2px 6px rgba(0, 0, 0, 0.06);
}

.quick-questions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 10px;
}

.quick-questions > span {
  color: #6b7280;
  font-size: 14px;
}

.quick-tag {
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  background: #f9fafb;
  border-color: #e5e7eb;
}

.quick-tag:hover {
  transform: translateY(-1px);
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.1) 0%, rgba(118, 75, 162, 0.1) 100%);
  border-color: rgba(102, 126, 234, 0.3);
}

.message-item {
  display: flex;
  gap: 16px;
  margin-bottom: 24px;
}

.message-item.user {
  flex-direction: row-reverse;
}

.message-bubble {
  max-width: 60%;
  padding: 16px 20px;
  border-radius: 16px;
  background: #f5f7fa;
  width: fit-content;
  min-width: 80px;
}

.message-item.user .message-bubble {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  width: fit-content;
  min-width: 80px;
  box-shadow: 0px 4px 12px rgba(102, 126, 234, 0.25);
}

.message-text {
  line-height: 1.8;
  font-size: 15px;
}

/* Markdown 渲染样式 */
.message-text :deep(h1),
.message-text :deep(h2),
.message-text :deep(h3),
.message-text :deep(h4),
.message-text :deep(h5),
.message-text :deep(h6) {
  margin: 16px 0 8px 0;
  font-weight: 600;
  color: #1f2937;
  line-height: 1.4;
  letter-spacing: -0.02em;
}

.message-text :deep(h1) {
  font-size: 22px;
  border-bottom: 2px solid #e4e7ed;
  padding-bottom: 8px;
}

.message-text :deep(h2) {
  font-size: 19px;
  border-bottom: 1px solid #e4e7ed;
  padding-bottom: 6px;
}

.message-text :deep(h3) {
  font-size: 17px;
}

.message-text :deep(h4) {
  font-size: 16px;
}

.message-text :deep(p) {
  margin: 8px 0;
}

.message-text :deep(ul),
.message-text :deep(ol) {
  margin: 8px 0;
  padding-left: 24px;
}

.message-text :deep(li) {
  margin: 4px 0;
}

.message-text :deep(blockquote) {
  margin: 12px 0;
  padding: 8px 16px;
  border-left: 4px solid #409eff;
  background: #f5f7fa;
  color: #606266;
}

.message-text :deep(code) {
  background: #f5f7fa;
  padding: 2px 6px;
  border-radius: 4px;
  font-family: 'Courier New', monospace;
  font-size: 13px;
  color: #e6a23c;
}

.message-text :deep(pre) {
  background: #f5f7fa;
  padding: 12px;
  border-radius: 6px;
  overflow-x: auto;
  margin: 12px 0;
}

.message-text :deep(pre code) {
  background: none;
  padding: 0;
  color: #606266;
}

.message-text :deep(strong) {
  font-weight: 600;
  color: #303133;
}

.message-text :deep(em) {
  font-style: italic;
  color: #606266;
}

.message-text :deep(a) {
  color: #409eff;
  text-decoration: none;
}

.message-text :deep(a:hover) {
  text-decoration: underline;
}

.message-text :deep(hr) {
  border: none;
  border-top: 1px solid #e4e7ed;
  margin: 16px 0;
}

.message-text :deep(table) {
  border-collapse: collapse;
  width: 100%;
  margin: 12px 0;
  font-size: 14px;
}

.message-text :deep(th),
.message-text :deep(td) {
  border: 1px solid #e4e7ed;
  padding: 8px 12px;
  text-align: left;
}

.message-text :deep(th) {
  background: #f5f7fa;
  font-weight: 600;
}

.message-sources {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
}

.message-item.user .message-sources {
  border-top-color: rgba(255, 255, 255, 0.2);
}

.sources-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 12px;
  color: #6b7280;
}

.sources-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.source-item {
  padding: 12px;
  background: rgba(0, 0, 0, 0.03);
  border-radius: 10px;
}

.source-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #606266;
  margin-bottom: 8px;
}

.source-relevance {
  width: 100px;
}

.loading .typing-dots {
  display: flex;
  gap: 5px;
  margin-bottom: 8px;
}

.typing-dots span {
  width: 10px;
  height: 10px;
  background: #909399;
  border-radius: 50%;
  animation: typing 1.4s infinite;
}

.typing-dots span:nth-child(2) { animation-delay: 0.2s; }
.typing-dots span:nth-child(3) { animation-delay: 0.4s; }

.loading-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
}

.loading-text {
  font-size: 13px;
  color: #909399;
  text-align: center;
  line-height: 1.5;
  animation: fadeInOut 3s ease-in-out infinite;
}

/* ============================================
   骨架屏样式
   ============================================ */
.skeleton-wrapper {
  display: flex;
  gap: 16px;
  margin-bottom: 24px;
}

.skeleton-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: linear-gradient(90deg, var(--color-bg-subtle) 25%, var(--color-bg-muted) 50%, var(--color-bg-subtle) 75%);
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.5s infinite;
  flex-shrink: 0;
}

.skeleton-bubbles {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 60%;
}

.skeleton-bubble {
  height: 20px;
  border-radius: 16px;
  background: linear-gradient(90deg, var(--color-bg-subtle) 25%, var(--color-bg-muted) 50%, var(--color-bg-subtle) 75%);
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.5s infinite;
}

.skeleton-bubble-lg {
  width: 320px;
  height: 24px;
}

.skeleton-bubble-md {
  width: 240px;
  height: 20px;
}

.skeleton-bubble-sm {
  width: 160px;
  height: 20px;
}

@keyframes skeleton-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

@keyframes fadeInOut {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 1; }
}

@keyframes typing {
  0%, 60%, 100% { transform: translateY(0); }
  30% { transform: translateY(-10px); }
}

.input-section {
  background: white;
  border-radius: 20px;
  padding: 20px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 4px 12px rgba(0, 0, 0, 0.06),
              0px 8px 24px rgba(0, 0, 0, 0.03);
}

.input-wrapper {
  margin-bottom: 10px;
}

.question-input :deep(.el-input__wrapper) {
  border-radius: 12px 0 0 12px;
}

.send-btn {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
  border: none !important;
  color: white !important;
  width: 60px;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.input-hint {
  display: flex;
  justify-content: center;
  gap: 15px;
  font-size: 12px;
  color: #6b7280;
}

/* 右侧信息栏 */
.info-sidebar {
  width: 280px;
  flex-shrink: 0;
}

.stat-card,
.source-card,
.tips-card {
  margin-bottom: 20px;
  border-radius: 16px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06),
              0px 2px 6px rgba(0, 0, 0, 0.05);
  border: none;
}

.stat-header {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 16px;
  letter-spacing: -0.01em;
}

.stat-header .el-icon {
  color: #667eea;
}

.stat-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.stat-item {
  text-align: center;
}

.stat-value {
  font-size: 32px;
  font-weight: 700;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.stat-label {
  font-size: 12px;
  color: #6b7280;
  margin-top: 4px;
}

.source-stats {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.source-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  background: #f9fafb;
  border-radius: 12px;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.04);
}

.source-item:hover {
  background: white;
  box-shadow: 0 0 0 1px rgba(102, 126, 234, 0.12),
              0px 2px 6px rgba(0, 0, 0, 0.06);
}

.source-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  box-shadow: 0px 2px 4px rgba(0, 0, 0, 0.1);
}

.source-icon.laws {
  background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%);
}

.source-icon.internal {
  background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);
}

.source-count {
  font-size: 24px;
  font-weight: 700;
  color: #1f2937;
  display: block;
}

.source-label {
  font-size: 12px;
  color: #6b7280;
}

.tips-list {
  margin: 0;
  padding-left: 20px;
  color: #374151;
  font-size: 14px;
  line-height: 2;
}

.tips-list li {
  margin-bottom: 4px;
}

@media (max-width: 992px) {
  .info-sidebar {
    display: none;
  }
}
</style>
