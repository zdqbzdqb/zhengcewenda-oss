import { randomUUID } from 'crypto';

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 1000;

const sessions = new Map();

function now() {
  return Date.now();
}

function cleanupExpiredSessions() {
  const cutoff = now() - SESSION_TTL_MS;
  for (const [sessionId, state] of sessions.entries()) {
    if ((state.updatedAt || 0) < cutoff) sessions.delete(sessionId);
  }

  if (sessions.size <= MAX_SESSIONS) return;
  const sorted = [...sessions.entries()].sort((a, b) => (a[1].updatedAt || 0) - (b[1].updatedAt || 0));
  for (const [sessionId] of sorted.slice(0, sessions.size - MAX_SESSIONS)) {
    sessions.delete(sessionId);
  }
}

export function ensureSessionId(sessionId) {
  return sessionId || randomUUID();
}

export function getConversationState(sessionId) {
  if (!sessionId) return null;
  cleanupExpiredSessions();
  return sessions.get(sessionId) || null;
}

export function clearConversationState(sessionId) {
  if (!sessionId) return;
  sessions.delete(sessionId);
}

export function saveClarificationState(sessionId, state) {
  if (!sessionId || !state) return null;
  cleanupExpiredSessions();

  const nextState = {
    ...state,
    status: 'awaiting_clarification',
    updatedAt: now()
  };
  sessions.set(sessionId, nextState);
  return nextState;
}

export function saveOpenContextState(sessionId, state) {
  if (!sessionId || !state) return null;
  cleanupExpiredSessions();

  const nextState = {
    ...state,
    status: 'open_context',
    updatedAt: now()
  };
  sessions.set(sessionId, nextState);
  return nextState;
}

const REGION_RE = /(北京|北京市|上海|上海市|天津|天津市|重庆|重庆市|河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|台湾|内蒙古|广西|西藏|宁夏|新疆|香港|澳门|省级|市级|县级|区级|中央|部委|军队|部队|事业单位|国企|单位层级|特殊机构|本级财政|财政部门)/;
const CATALOG_RE = /(集中采购目录|集中采购|目录内|目录外|纳入目录|未纳入|没有纳入|不在目录|不属于目录|属于目录|框架协议|电子卖场|协议供货|定点采购|网上商城|采购限额|限额标准|公开招标数额标准|招标限额)/;
const OBJECT_RE = /(货物|服务|工程|信息化|软件|系统|硬件|电脑|计算机|服务器|打印机|办公设备|办公用品|家具|车辆|物业|安保|保洁|绿化|维修|修缮|装修|改造|施工|营房|营区|会议|培训|咨询|审计|监理|设计|造价)/;
const AMOUNT_RE = /(\d+(?:\.\d+)?\s*(万元|万|元)|预算|金额|价款|估算价|采购额)/;
const YES_NO_RE = /^(是|不是|否|对|不对|属于|不属于|有|没有|无|暂不清楚|不知道|不确定)/;
const NEW_QUESTION_RE = /(怎么规定|规定是什么|法律依据|依据是什么|哪条|如何处理|怎么办|能不能|是否可以|评标|专家|投诉|质疑|合同|验收|应急采购|紧急采购|单一来源|进口产品|涉密|今天|吃什么)/;
const EXPLICIT_NEW_QUESTION_RE = /^(我还有个问题|还有个问题|另一个问题|另外一个问题|再问一个|换个问题|新问题|顺便问|我想问|请问).{0,80}(怎么|如何|怎么办|采购|处理|规定|依据|流程|方式|能否|是否)|^(我想|我要|我们想|我们要).{0,40}(采购|买|购买|整修|维修|修缮|装修|改造|建设|服务|租赁|委托)/;

function hasNewQuestionSignal(text) {
  return NEW_QUESTION_RE.test(text);
}

function hasExplicitNewQuestionSignal(text) {
  return EXPLICIT_NEW_QUESTION_RE.test(text);
}

function hasClarificationSignal(text) {
  return YES_NO_RE.test(text) ||
    REGION_RE.test(text) ||
    CATALOG_RE.test(text) ||
    OBJECT_RE.test(text) ||
    AMOUNT_RE.test(text);
}

function hasConcreteFieldSignal(text) {
  return YES_NO_RE.test(text) ||
    REGION_RE.test(text) ||
    CATALOG_RE.test(text) ||
    AMOUNT_RE.test(text);
}

export function isClarificationResponse(question, previousState) {
  const text = String(question || '').trim();
  if (!text || !previousState || !['awaiting_clarification', 'open_context'].includes(previousState.status)) return false;
  if (text.length > 160) return false;
  if (hasExplicitNewQuestionSignal(text)) return false;
  const hasClarification = hasClarificationSignal(text);
  if (!hasClarification) return false;
  if (hasNewQuestionSignal(text) && !hasConcreteFieldSignal(text)) return false;
  return true;
}

export function buildClarifiedQuestion(question, previousState) {
  const base = previousState?.effectiveQuestion || previousState?.originalQuestion || '';
  const addition = String(question || '').trim();
  if (!base) return addition;
  return `${base}。用户补充：${addition}`;
}

export function getConversationSnapshot(sessionId) {
  const state = getConversationState(sessionId);
  if (!state) return null;
  return {
    status: state.status,
    originalQuestion: state.originalQuestion,
    effectiveQuestion: state.effectiveQuestion,
    missingFields: state.missingFields || [],
    clarificationQuestions: state.clarificationQuestions || [],
    updatedAt: state.updatedAt
  };
}

export default {
  ensureSessionId,
  getConversationState,
  clearConversationState,
  saveClarificationState,
  saveOpenContextState,
  isClarificationResponse,
  buildClarifiedQuestion,
  getConversationSnapshot
};
