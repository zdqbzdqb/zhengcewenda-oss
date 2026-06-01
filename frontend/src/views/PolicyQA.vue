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
              <BotAvatar :state="'idle'" />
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
              <div v-if="msg.content" class="message-text" v-html="formatMessage(msg.content)"></div>

              <div v-if="false && msg.guideWelcome" class="welcome-router">
                <div class="welcome-router-header">
                  <div class="welcome-router-kicker">先确认你想解决哪类问题</div>
                  <div class="welcome-router-title">我会根据选择继续追问关键条件，再给出更贴合的办理建议。</div>
                </div>
                <div class="welcome-router-grid">
                  <button
                    v-for="intent in firstLayerGuideOptions"
                    :key="intent.value"
                    type="button"
                    class="welcome-router-card"
                    @click="startGuidedFlow(intent.value)"
                  >
                    <span class="welcome-card-title">{{ intent.label }}</span>
                    <span class="welcome-card-desc">{{ intent.description }}</span>
                  </button>
                  <button type="button" class="welcome-router-card muted" @click="focusFreeQuestion">
                    <span class="welcome-card-title">其他问题</span>
                    <span class="welcome-card-desc">直接输入问题，我会先判断是否属于采购政策场景。</span>
                  </button>
                </div>
              </div>

              <div v-if="false && msg.guidePanel" class="guided-panel guided-panel-inline" :class="{ 'is-clarifying': activeClarificationMessage }">
                <div class="guided-panel-header">
                  <div>
                    <div class="guided-kicker">{{ activeClarificationMessage ? '继续把事项问清楚' : '按条件生成一个更准的问题' }}</div>
                    <div class="guided-title">{{ activeGuideTitle }}</div>
                  </div>
                  <span class="guided-task-badge">{{ activeGuideIntentLabel }}</span>
                </div>

                <div class="guided-panel-body">
                  <div class="guided-mode-row" v-if="!activeClarificationMessage && !guideModeLocked">
                    <span class="guided-mode-label">问题类型</span>
                    <button
                      v-for="intent in guidedIntentOptions"
                      :key="intent.value"
                      type="button"
                      class="guide-pill guide-pill-primary"
                      :class="{ active: selectedGuideIntent === intent.value }"
                      :disabled="loading"
                      @click="selectGuideIntent(intent.value)"
                    >
                      {{ intent.label }}
                    </button>
                  </div>

                  <div class="guided-summary" v-if="selectedGuideSummary.length">
                    <span class="guided-summary-label">已选条件</span>
                    <span
                      v-for="item in selectedGuideSummary"
                      :key="item.key"
                      class="guided-summary-chip"
                    >
                      {{ item.label }}
                    </span>
                  </div>

                  <div class="guided-groups">
                    <div
                      v-for="(group, groupIndex) in visibleGuideGroups"
                      :key="group.id"
                      class="guided-group"
                      :class="{ selected: Boolean(selectedGuideOptions[group.id]) }"
                    >
                      <div class="guided-group-heading">
                        <span class="guided-group-step">{{ groupIndex + 1 }}</span>
                        <div>
                          <div class="guided-group-title">{{ group.label }}</div>
                          <div class="guided-group-hint">{{ group.hint }}</div>
                        </div>
                      </div>
                      <div class="guided-options">
                        <button
                          v-for="option in group.options"
                          :key="option.value"
                          type="button"
                          class="guide-pill"
                          :class="{ active: selectedGuideOptions[group.id] === option.value }"
                          :disabled="loading"
                          @click="selectGuideOption(group.id, option.value)"
                        >
                          <span class="guide-pill-mark"></span>
                          {{ option.label }}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div class="guided-compose">
                    <div class="guided-compose-main">
                      <div class="guided-compose-label">还可以补一句具体情况</div>
                      <el-input
                        v-model="guideSupplement"
                        class="guided-input"
                        size="small"
                        :disabled="loading"
                        placeholder="例如：买电脑，150万元，北京地区，未纳入集中采购目录"
                        @keyup.enter="submitGuidedQuestion"
                      />
                    </div>
                    <div class="guided-actions">
                      <el-button
                        type="primary"
                        size="small"
                        :disabled="!canSubmitGuidedQuestion || loading"
                        @click="submitGuidedQuestion"
                      >
                        {{ activeClarificationMessage ? '带着补充继续判断' : '带着这些条件提问' }}
                      </el-button>
                      <el-button size="small" text :disabled="loading" @click="clearGuideSelections">
                        清空
                      </el-button>
                    </div>
                  </div>
                </div>
              </div>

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
          <div v-if="relatedQuestions.length > 0" class="related-questions-bar">
            <div class="related-bar-label">
              <el-icon><QuestionFilled /></el-icon>
              <span>相关问题</span>
            </div>
            <button
              v-for="(item, index) in relatedQuestions.slice(0, 3)"
              :key="index"
              type="button"
              class="related-question-chip"
              @click="askRelatedQuestion(item.question)"
            >
              <span>{{ item.question }}</span>
            </button>
          </div>
          <div class="input-wrapper">
            <el-autocomplete
              v-model="question"
              :fetch-suggestions="fetchSuggestions"
              :trigger-on-focus="false"
              placeholder="输入您的问题..."
              @select="handleSelect"
              @keyup.enter="sendQuestion"
              :disabled="loading"
              size="large"
              class="question-input"
              clearable
              :popper-class="'search-suggestions-popper'"
            >
              <template #default="{ item }">
                <div class="suggestion-item">
                  <span class="suggestion-text">{{ item.value }}</span>
                  <div class="suggestion-meta">
                    <el-tag
                      :type="getSourceType(item.source)"
                      size="small"
                    >
                      {{ getSourceLabel(item.source) }}
                    </el-tag>
                    <span v-if="item.count" class="suggestion-count">
                      {{ item.count }}次
                    </span>
                  </div>
                </div>
              </template>
              <template #append>
                <el-button @click="sendQuestion" :loading="loading" class="send-btn">
                  <el-icon><Position /></el-icon>
                </el-button>
              </template>
            </el-autocomplete>
          </div>
          <div class="input-hint">
            <button v-if="false" type="button" class="guide-hint-button" :class="{ active: activeClarificationMessage }" @click="openGuidedDrawer">
              <el-icon><Reading /></el-icon>
              <span>{{ activeClarificationMessage ? '补充条件' : '结构化提问' }}</span>
            </button>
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
                <el-icon><Document /></el-icon>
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

    <!-- 历史记录抽屉 -->
    <el-drawer
      v-model="historyDrawerVisible"
      title="问答历史"
      direction="rtl"
      size="450px"
    >
      <div class="history-drawer-content">
        <el-input
          v-model="historySearch"
          placeholder="搜索历史问题"
          clearable
          @input="searchHistory"
          class="history-search"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>

        <div class="history-list" v-loading="historyLoading">
          <el-empty v-if="historyList.length === 0" description="暂无历史记录" />

          <div
            v-for="item in historyList"
            :key="item.id"
            class="history-item"
            @click="reaskQuestion(item.question)"
          >
            <div class="history-header">
              <span class="history-time">{{ formatHistoryTime(item.created_at) }}</span>
              <el-tag size="small" type="info">{{ item.response_time }}ms</el-tag>
            </div>
            <div class="history-question">{{ item.question }}</div>
            <div class="history-answer">{{ item.answer_preview }}...</div>
          </div>
        </div>

        <el-pagination
          v-if="historyTotal > 0"
          v-model:current-page="historyPage"
          :page-size="20"
          :total="historyTotal"
          layout="prev, pager, next"
          @current-change="loadHistory"
          class="history-pagination"
        />
      </div>
    </el-drawer>

    <!-- 历史记录按钮 -->
    <el-button
      class="history-btn"
      type="primary"
      circle
      @click="openHistory"
    >
      <el-icon><Clock /></el-icon>
    </el-button>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, nextTick, h } from 'vue';
import {
  ChatDotRound, Position, Document, DataAnalysis,
  CircleCheck, User, Folder, InfoFilled, Reading, Clock, Search, QuestionFilled
} from '@element-plus/icons-vue';
import api from '../api';
import MarkdownIt from 'markdown-it';
import { ElMessage } from 'element-plus';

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
const createSessionId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `qa-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};
const qaSessionId = ref(createSessionId());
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

// 历史记录相关
const historyDrawerVisible = ref(false);
const historyList = ref([]);
const historyPage = ref(1);
const historyTotal = ref(0);
const historySearch = ref('');
const historyLoading = ref(false);

// 相关问题推荐
const relatedQuestions = ref([]);

const guideSupplement = ref('');
const selectedGuideIntent = ref('');
const guideModeLocked = ref(false);
const selectedGuideOptions = reactive({});

const firstLayerGuideOptions = [
  { label: '问流程/方式', value: 'method_decision', description: '例如买设备、做工程、采购服务，想知道怎么走程序。' },
  { label: '问政策规定', value: 'policy_lookup', description: '例如应急采购、单一来源、进口产品等制度依据。' },
  { label: '问特殊情形', value: 'special_scenario', description: '例如评审专家离场、开评标异常、质疑投诉处置。' },
  { label: '问材料清单', value: 'materials', description: '例如立项、审批、采购文件、验收需要准备什么。' }
];

const guidedIntentOptions = [
  { label: '判断采购方式', value: 'method_decision', prompt: '我想判断采购方式' },
  { label: '咨询办理流程', value: 'process_guidance', prompt: '我想咨询采购办理流程' },
  { label: '查询政策规定', value: 'policy_lookup', prompt: '我想查询采购政策规定' },
  { label: '处理特殊情形', value: 'special_scenario', prompt: '我想咨询采购活动中的特殊情形处理' },
  { label: '准备材料清单', value: 'materials', prompt: '我想确认需要准备哪些采购材料' }
];

const guideGroups = [
  {
    id: 'objectType',
    label: '采购对象',
    hint: '先判断是买货物、买服务，还是做工程。',
    appliesTo: ['method_decision', 'process_guidance', 'materials'],
    options: [
      { label: '货物/设备', value: 'goods', prompt: '采购对象属于货物或设备' },
      { label: '服务', value: 'services', prompt: '采购对象属于服务' },
      { label: '工程/施工', value: 'engineering', prompt: '采购对象属于工程、施工或修缮' },
      { label: '信息化项目', value: 'it', prompt: '采购对象属于信息化、软件或系统项目' }
    ]
  },
  {
    id: 'regionLevel',
    label: '地区/层级',
    hint: '用于锁定本地目录、限额和单位适用规则。',
    appliesTo: ['method_decision', 'process_guidance', 'materials'],
    options: [
      { label: '北京地区', value: 'beijing', prompt: '北京地区' },
      { label: '省级单位', value: 'province', prompt: '省级预算单位' },
      { label: '市级单位', value: 'city', prompt: '市级预算单位' },
      { label: '县区级单位', value: 'county', prompt: '县区级预算单位' },
      { label: '部队/特殊机构', value: 'special', prompt: '属于部队或特殊机构' }
    ]
  },
  {
    id: 'catalogStatus',
    label: '目录/框架',
    hint: '会影响是否走集采机构、框架协议或电子卖场。',
    appliesTo: ['method_decision', 'process_guidance'],
    options: [
      { label: '未纳入集中采购目录', value: 'not_catalog', prompt: '未纳入集中采购目录' },
      { label: '已纳入集中采购目录', value: 'in_catalog', prompt: '已纳入集中采购目录' },
      { label: '框架协议/电子卖场', value: 'framework', prompt: '纳入框架协议、协议供货或电子卖场' },
      { label: '暂不清楚', value: 'unknown_catalog', prompt: '暂不清楚是否纳入集中采购目录或框架协议' }
    ]
  },
  {
    id: 'thresholdStatus',
    label: '招标标准',
    hint: '用于判断是否原则上应公开招标。',
    appliesTo: ['method_decision', 'process_guidance'],
    options: [
      { label: '已达到公开招标标准', value: 'above_threshold', prompt: '已达到本级公开招标数额标准' },
      { label: '未达到公开招标标准', value: 'below_threshold', prompt: '未达到本级公开招标数额标准' },
      { label: '还没核对', value: 'unknown_threshold', prompt: '暂不清楚本级公开招标数额标准' }
    ]
  },
  {
    id: 'stage',
    label: '采购阶段',
    hint: '政策和特情问题通常先按发生阶段定位。',
    appliesTo: ['special_scenario', 'policy_lookup', 'materials'],
    options: [
      { label: '立项/需求阶段', value: 'planning', prompt: '发生在立项或采购需求阶段' },
      { label: '采购文件阶段', value: 'document', prompt: '发生在采购文件编制或发布阶段' },
      { label: '评审/评标阶段', value: 'evaluation', prompt: '发生在评审或评标阶段' },
      { label: '合同/验收阶段', value: 'contract', prompt: '发生在合同履行或验收阶段' },
      { label: '质疑投诉阶段', value: 'challenge', prompt: '发生在质疑投诉阶段' }
    ]
  },
  {
    id: 'specialFlag',
    label: '特殊情形',
    hint: '应急、涉密、进口、单一来源会改变论证和审批要求。',
    appliesTo: ['method_decision', 'process_guidance', 'policy_lookup', 'special_scenario'],
    options: [
      { label: '无特殊情形', value: 'none', prompt: '无应急、涉密、进口、单一来源等特殊情形' },
      { label: '应急采购', value: 'urgent', prompt: '存在应急或紧急采购情形' },
      { label: '涉密', value: 'confidential', prompt: '存在涉密情形' },
      { label: '进口产品', value: 'imported', prompt: '涉及进口产品' },
      { label: '单一来源', value: 'single_source', prompt: '可能涉及单一来源采购' }
    ]
  }
];

const activeClarificationMessage = computed(() => {
  for (let i = messages.value.length - 1; i >= 0; i--) {
    const msg = messages.value[i];
    if (msg.role === 'assistant' && msg.clarificationState?.status === 'awaiting_clarification') {
      return msg;
    }
  }
  return null;
});

const selectedIntentConfig = computed(() =>
  guidedIntentOptions.find(item => item.value === selectedGuideIntent.value) || null
);

const activeGuideIntentLabel = computed(() => {
  const route = activeGuideRoute.value;
  const config = guidedIntentOptions.find(item => item.value === route);
  return config?.label || '结构化提问';
});

const activeGuideTitle = computed(() => {
  if (activeClarificationMessage.value) {
    return '我已保留上一轮问题，只需要补齐下面影响结论的条件。';
  }

  const titles = {
    method_decision: '先把采购对象、地区层级、目录状态和招标标准补清楚，我再判断怎么走程序。',
    process_guidance: '先确认采购类型和适用层级，再整理可执行的办理步骤。',
    policy_lookup: '先圈定政策主题和发生阶段，减少答非所问。',
    special_scenario: '先定位采购阶段和异常情形，再给出处置建议和风险点。',
    materials: '先确认事项类型和阶段，再整理材料清单。'
  };

  return titles[activeGuideRoute.value] || '按下面几项补齐事实，也可以直接写一句具体情况。';
});

const activeGuideRoute = computed(() => {
  const route = activeClarificationMessage.value?.analysis?.questionRoute?.route ||
    activeClarificationMessage.value?.clarificationState?.route;
  return route || selectedGuideIntent.value || 'method_decision';
});

function groupMatchesClarification(group) {
  const state = activeClarificationMessage.value?.clarificationState;
  if (!state) return true;
  const missingText = [
    ...(state.missingFields || []),
    ...(state.clarificationQuestions || [])
  ].join(' ');

  if (!missingText) return true;
  if (group.id === 'objectType') return /对象|类型|货物|服务|工程|信息化|category/.test(missingText);
  if (group.id === 'regionLevel') return /地区|单位层级|特殊机构|region/.test(missingText);
  if (group.id === 'catalogStatus') return /目录|框架|电子卖场|catalog/.test(missingText);
  if (group.id === 'thresholdStatus') return /公开招标|数额标准|限额|threshold/.test(missingText);
  return group.id === 'specialFlag';
}

const visibleGuideGroups = computed(() => {
  const route = activeGuideRoute.value;
  return guideGroups
    .filter(group => group.appliesTo.includes(route) || activeClarificationMessage.value)
    .filter(groupMatchesClarification)
    .slice(0, activeClarificationMessage.value ? 4 : 5);
});

const selectedGuideSummary = computed(() => {
  const summary = [];

  if (!activeClarificationMessage.value && selectedIntentConfig.value && !guideModeLocked.value) {
    summary.push({
      key: 'intent',
      label: selectedIntentConfig.value.label
    });
  }

  for (const group of guideGroups) {
    const value = selectedGuideOptions[group.id];
    if (!value) continue;
    const option = group.options.find(item => item.value === value);
    if (option) {
      summary.push({
        key: group.id,
        label: `${group.label}：${option.label}`
      });
    }
  }

  return summary;
});

const hasGuideSelections = computed(() =>
  Boolean(selectedGuideIntent.value) ||
  Object.values(selectedGuideOptions).some(Boolean)
);

const canSubmitGuidedQuestion = computed(() =>
  hasGuideSelections.value || guideSupplement.value.trim().length > 0
);

function selectGuideIntent(value) {
  selectedGuideIntent.value = selectedGuideIntent.value === value ? '' : value;
}

function showInlineGuidePanel() {
  const target = activeClarificationMessage.value;
  if (target) {
    target.guidePanel = true;
    scrollToBottom();
    return;
  }

  const last = messages.value[messages.value.length - 1];
  if (last?.role === 'assistant' && last.guideWelcome) {
    last.guideWelcome = false;
    last.guidePanel = true;
    scrollGuidePanelToTop();
    return;
  }

  if (last?.role === 'assistant' && last.guidePanel) {
    scrollToBottom();
    return;
  }

  messages.value.push({
    role: 'assistant',
    content: '',
    guidePanel: true
  });
  scrollToBottom();
}

function startGuidedFlow(value) {
  selectedGuideIntent.value = value;
  guideModeLocked.value = true;
  showInlineGuidePanel();
}

function openGuidedDrawer() {
  if (!activeClarificationMessage.value) {
    guideModeLocked.value = false;
  }
  showInlineGuidePanel();
}

function focusFreeQuestion() {
  nextTick(() => {
    const input = document.querySelector('.question-input input');
    if (input) input.focus();
  });
}

function selectGuideOption(groupId, value) {
  selectedGuideOptions[groupId] = selectedGuideOptions[groupId] === value ? '' : value;
}

function clearGuideSelections() {
  selectedGuideIntent.value = '';
  guideModeLocked.value = false;
  guideSupplement.value = '';
  for (const key of Object.keys(selectedGuideOptions)) {
    delete selectedGuideOptions[key];
  }
}

function getOptionPrompt(groupId, value) {
  const group = guideGroups.find(item => item.id === groupId);
  return group?.options.find(item => item.value === value)?.prompt || '';
}

function buildGuidedQuestionText(baseText = '') {
  const parts = [];
  const base = baseText.trim();
  if (base) parts.push(base);
  if (!activeClarificationMessage.value && selectedIntentConfig.value?.prompt) {
    parts.push(selectedIntentConfig.value.prompt);
  }

  for (const [groupId, value] of Object.entries(selectedGuideOptions)) {
    const prompt = getOptionPrompt(groupId, value);
    if (prompt) parts.push(prompt);
  }

  const supplement = guideSupplement.value.trim();
  if (supplement) parts.push(supplement);

  return [...new Set(parts)].join('；');
}

function submitGuidedQuestion() {
  if (!canSubmitGuidedQuestion.value || loading.value) return;
  const composed = buildGuidedQuestionText('');
  if (!composed) return;
  sendQuestion(composed);
}

// 防抖定时器
let debounceTimer = null;

// 搜索建议相关函数
const fetchSuggestions = (queryString, callback) => {
  if (!queryString || queryString.length < 2) {
    callback([]);
    return;
  }

  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(async () => {
    try {
      const res = await api.getSearchSuggestions(queryString);
      if (res.data.success) {
        callback(res.data.data.map(item => ({
          value: item.text,
          source: item.source,
          count: item.count
        })));
      } else {
        callback([]);
      }
    } catch (error) {
      console.error('获取搜索建议失败:', error);
      callback([]);
    }
  }, 300);
};

const handleSelect = (item) => {
  question.value = item.value;
  sendQuestion();
};

const getSourceType = (source) => {
  return {
    'history': 'success',
    'regulation': 'warning',
    'common': 'info'
  }[source] || 'info';
};

const getSourceLabel = (source) => {
  return {
    'history': '历史',
    'regulation': '法规',
    'common': '常见'
  }[source] || '';
};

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

const sendQuestion = async (rawQuestion = '') => {
  if (loading.value) return;

  const userQuestion = typeof rawQuestion === 'string' && rawQuestion
    ? rawQuestion.trim()
    : question.value.trim();
  if (!userQuestion.trim()) return;
  question.value = '';
  clearGuideSelections();
  messages.value.forEach((msg) => {
    if (msg.role === 'assistant') msg.guidePanel = false;
  });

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
    onDone(sources, relatedQuestionsData, analysis, sessionId, clarificationState) {
      if (sessionId) {
        qaSessionId.value = sessionId;
      }
      streamMsg.sources = sources;
      streamMsg.analysis = analysis;
      streamMsg.clarificationState = clarificationState;
      messages.value.forEach((msg) => {
        if (msg.role === 'assistant') msg.clarificationState = null;
        if (msg.role === 'assistant') msg.guidePanel = false;
      });

      // 更新相关问题推荐
      if (relatedQuestionsData && relatedQuestionsData.length > 0) {
        relatedQuestions.value = relatedQuestionsData;
      } else {
        relatedQuestions.value = [];
      }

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
  }, { sessionId: qaSessionId.value });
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

const scrollGuidePanelToTop = () => {
  nextTick(() => {
    if (chatContainer.value) {
      chatContainer.value.scrollTop = 0;
    }
  });
};

// 历史记录相关函数
const openHistory = async () => {
  historyDrawerVisible.value = true;
  await loadHistory();
};

const loadHistory = async () => {
  try {
    historyLoading.value = true;
    const res = await api.getQAHistory({
      page: historyPage.value,
      pageSize: 20,
      search: historySearch.value
    });

    if (res.data.success) {
      historyList.value = res.data.data.list;
      historyTotal.value = res.data.data.total;
    }
  } catch (error) {
    ElMessage.error('加载历史记录失败');
  } finally {
    historyLoading.value = false;
  }
};

const searchHistory = () => {
  historyPage.value = 1;
  loadHistory();
};

const reaskQuestion = (q) => {
  question.value = q;
  historyDrawerVisible.value = false;
  sendQuestion();
};

const formatHistoryTime = (dateStr) => {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = now - date;

  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}天前`;

  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
};

// 相关问题推荐相关函数
const askRelatedQuestion = (q) => {
  question.value = q;
  // 清空当前推荐列表
  relatedQuestions.value = [];
  // 滚动到顶部
  // 发送问题
  sendQuestion();
};

const getReasonTagType = (reason) => {
  const typeMap = {
    '相似问题': 'success',
    '相关法规': 'warning',
    '同类问题': 'info'
  };
  return typeMap[reason] || 'info';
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

.message-bubble.guide-bubble {
  max-width: min(760px, 86%);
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

.welcome-router {
  width: min(620px, 100%);
}

.welcome-router-header {
  margin-bottom: 14px;
}

.welcome-router-kicker {
  font-size: 13px;
  font-weight: 700;
  color: #2563eb;
}

.welcome-router-title {
  margin-top: 4px;
  color: #4b5563;
  font-size: 14px;
  line-height: 1.6;
}

.welcome-router-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.welcome-router-card {
  min-height: 86px;
  padding: 14px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #fff;
  text-align: left;
  cursor: pointer;
  transition: all 0.18s ease;
}

.welcome-router-card:hover {
  border-color: #93c5fd;
  background: #eff6ff;
  transform: translateY(-1px);
  box-shadow: 0 6px 18px rgba(37, 99, 235, 0.12);
}

.welcome-router-card.muted {
  background: #f9fafb;
}

.welcome-card-title {
  display: block;
  color: #1f2937;
  font-size: 15px;
  font-weight: 700;
}

.welcome-card-desc {
  display: block;
  margin-top: 6px;
  color: #6b7280;
  font-size: 13px;
  line-height: 1.5;
}

.guide-hint-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border: 1px solid #dbe3ef;
  border-radius: 999px;
  background: #fff;
  color: #2563eb;
  font-size: 12px;
  cursor: pointer;
}

.guide-hint-button.active {
  border-color: #2563eb;
  background: #eff6ff;
}

.guided-panel {
  border: 1px solid #dbe3ef;
  border-radius: 14px;
  background: #f8fafc;
  padding: 14px;
  margin-bottom: 12px;
}

.guided-panel-inline {
  width: min(760px, 100%);
  margin: 2px 0 0;
  background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08);
}

.guided-panel.is-clarifying {
  border-color: #93c5fd;
  background: linear-gradient(180deg, #f8fbff 0%, #ffffff 100%);
}

.guided-panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #e5e7eb;
}

.guided-kicker {
  font-size: 12px;
  font-weight: 700;
  color: #2563eb;
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.guided-title {
  margin-top: 5px;
  max-width: 560px;
  font-size: 14px;
  color: #1f2937;
  line-height: 1.55;
  text-wrap: pretty;
}

.guided-task-badge {
  flex: 0 0 auto;
  min-height: 26px;
  padding: 5px 10px;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.guided-toggle {
  flex: 0 0 auto;
  height: 28px;
  padding: 0 10px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: white;
  color: #4b5563;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.18s ease;
}

.guided-toggle:hover {
  border-color: #93c5fd;
  color: #1d4ed8;
}

.guided-panel-body {
  margin-top: 12px;
}

.guided-mode-row,
.guided-options {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.guided-mode-row {
  align-items: center;
  margin-bottom: 12px;
  padding: 8px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.72);
}

.guided-mode-label {
  flex: 0 0 auto;
  margin-right: 2px;
  color: #6b7280;
  font-size: 12px;
  font-weight: 700;
}

.guided-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.guided-summary-label {
  color: #6b7280;
  font-size: 12px;
  font-weight: 700;
}

.guided-summary-chip {
  max-width: 100%;
  padding: 4px 8px;
  border-radius: 999px;
  background: #eef2ff;
  color: #3730a3;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
}

.guided-groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.guided-group {
  min-width: 0;
  padding: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #ffffff;
  transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
}

.guided-group.selected {
  border-color: #93c5fd;
  background: #f8fbff;
  box-shadow: 0 5px 14px rgba(37, 99, 235, 0.08);
}

.guided-group-heading {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
  margin-bottom: 9px;
}

.guided-group-step {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #2563eb;
  font-size: 12px;
  font-weight: 800;
  line-height: 24px;
  text-align: center;
}

.guided-group-title {
  color: #1f2937;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.25;
}

.guided-group-hint {
  margin-top: 3px;
  color: #6b7280;
  font-size: 12px;
  line-height: 1.35;
  text-wrap: pretty;
}

.guide-pill {
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid #dbe3ef;
  border-radius: 8px;
  background: white;
  color: #374151;
  font-size: 13px;
  line-height: 30px;
  cursor: pointer;
  transition: all 0.16s ease;
  text-align: left;
  white-space: normal;
}

.guide-pill:hover {
  border-color: #93c5fd;
  background: #eff6ff;
  color: #1d4ed8;
}

.guide-pill.active {
  border-color: #2563eb;
  background: #2563eb;
  color: white;
  box-shadow: 0 2px 6px rgba(37, 99, 235, 0.18);
}

.guide-pill-primary {
  border-radius: 999px;
  font-weight: 600;
}

.guide-pill-mark {
  display: none;
}

.guided-compose {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 12px;
  margin-top: 12px;
  padding: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #ffffff;
}

.guided-compose-main {
  min-width: 0;
}

.guided-compose-label {
  margin-bottom: 6px;
  color: #4b5563;
  font-size: 12px;
  font-weight: 700;
}

.guided-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.guided-input :deep(.el-input__wrapper) {
  border-radius: 10px;
}

.related-questions-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  min-height: 32px;
  overflow-x: auto;
  scrollbar-width: thin;
}

.related-bar-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 0 0 auto;
  color: #6b7280;
  font-size: 12px;
  font-weight: 600;
}

.related-bar-label .el-icon {
  color: #667eea;
  font-size: 14px;
}

.related-question-chip {
  flex: 0 1 auto;
  max-width: 260px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid #e5e7eb;
  border-radius: 999px;
  background: #f9fafb;
  color: #374151;
  font-size: 13px;
  line-height: 28px;
  cursor: pointer;
  transition: all 0.18s ease;
}

.related-question-chip span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.related-question-chip:hover {
  border-color: #c7d2fe;
  background: #eef2ff;
  color: #4f46e5;
}

.input-wrapper {
  margin-bottom: 10px;
}

.question-input {
  width: 100%;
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

/* 搜索建议样式 */
.suggestion-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
  width: 100%;
}

.suggestion-text {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 12px;
  font-size: 14px;
  color: #303133;
}

.suggestion-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.suggestion-count {
  color: #909399;
  font-size: 12px;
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

/* 历史记录按钮 */
.history-btn {
  position: fixed;
  bottom: 30px;
  right: 30px;
  width: 56px;
  height: 56px;
  font-size: 24px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  z-index: 1000;
}

/* 历史记录抽屉 */
.history-drawer-content {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.history-search {
  margin-bottom: 20px;
}

.history-list {
  flex: 1;
  overflow-y: auto;
  margin-bottom: 20px;
}

.history-item {
  padding: 16px;
  margin-bottom: 12px;
  background: #f9fafb;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.history-item:hover {
  background: #f3f4f6;
  transform: translateX(-4px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.history-time {
  font-size: 12px;
  color: #9ca3af;
}

.history-question {
  font-weight: 500;
  color: #1f2937;
  margin-bottom: 8px;
  line-height: 1.5;
}

.history-answer {
  font-size: 13px;
  color: #6b7280;
  line-height: 1.6;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.history-pagination {
  justify-content: center;
  margin-top: auto;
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

  .guided-groups,
  .guided-compose {
    grid-template-columns: 1fr;
  }

  .guided-actions {
    justify-content: stretch;
  }

  .guided-actions .el-button {
    width: 100%;
  }
}

@media (max-width: 640px) {
  .chat-messages {
    padding: 18px;
  }

  .message-item {
    gap: 10px;
  }

  .message-item.has-guide {
    gap: 0;
  }

  .message-item.has-guide .message-avatar {
    display: none;
  }

  .message-bubble.guide-bubble {
    width: 100%;
    max-width: 100%;
  }

  .guided-panel {
    padding: 12px;
  }

  .guided-panel-header {
    display: block;
  }

  .guided-task-badge {
    display: inline-flex;
    margin-top: 10px;
  }

  .guided-mode-row {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: thin;
  }

  .guided-mode-label,
  .guide-pill-primary {
    flex: 0 0 auto;
  }

  .guided-options {
    gap: 6px;
  }

  .guide-pill {
    max-width: 100%;
  }
}

/* 搜索建议下拉框全局样式 */
:global(.search-suggestions-popper) {
  border-radius: 12px !important;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12) !important;
  border: 1px solid #e4e7ed !important;
}

:global(.search-suggestions-popper .el-autocomplete-suggestion__list) {
  padding: 4px 0 !important;
}

:global(.search-suggestions-popper .el-autocomplete-suggestion__wrap) {
  max-height: 280px !important;
}

:global(.search-suggestions-popper li) {
  padding: 8px 16px !important;
  line-height: 1.5 !important;
  transition: background-color 0.2s !important;
}

:global(.search-suggestions-popper li:hover) {
  background-color: #f5f7fa !important;
}

:global(.search-suggestions-popper li.highlighted) {
  background-color: #f0f2f5 !important;
}
</style>
