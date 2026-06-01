# 问答质量层说明

更新时间：2026-05-12

本轮在 `feature/weknora-simplified-qa` 分支新增轻量问答质量层，目标是在离线局域网可部署的前提下，让内部法规库的命中证据更贴题、回答更少跑偏。

## 处理链路

1. Wiki、知识块、向量、图谱和 BM25 先完成混合召回；在内部法规场景中，Wiki / Chunk / Graph / Dense 证据优先，BM25 降级为精确关键词辅助和兜底线索。
2. 对融合后的候选证据池调用本地 LLM 做一次证据重排，优先选择最能直接回答用户问题的内部制度条款、知识页、表格块或限额规则。
3. 生成结构化证据包，分为直接证据、辅助证据、弱证据，并把命中词和证据摘录注入最终回答 prompt。
4. 回答生成后，再调用本地 LLM 做校验，重点检查是否编造金额或标准、遗漏用户已给事实、引用了证据里没有的内容。
5. 如果校验模型能给出完整修订答案，则使用修订答案；如果不能修订或模型不可用，保留原答案并记录日志。

## 内网反馈修复

2026-05-12 根据目标机导入内部法规后的反馈，修复了“知识库诊断召回很好，但智能问答最终没有采用内部限额证据”的问题：

- BM25 原始分数不再直接参与最终证据排序，避免高分通用条款压过 Wiki、知识块、图谱和向量召回到的内部细则。
- 对 `金额达到`、`100万元`、`物资、服务采购项目`、`通专类别`、`提报`、`经费限额` 等内部限额和提报路径证据加权。
- 当本地 LLM 流式生成失败、系统进入确定性兜底回答时，兜底模板会主动读取命中的限额/金额/提报证据句，不再机械提示“知识库没有足够信息”。
- embedding 输入长度改为可配置，默认更保守，降低目标机向量模型报 `the input length exceeds the context length` 的概率。

2026-05-12 继续根据目标机多轮问答反馈，修复上下文误合并和补充信息未吸收的问题：

- “我还有个问题”“另一个问题”“换个问题”“我想整修/采购/维修/改造……”等显式新问题不再被合并进上一轮上下文。
- 对短句补充仍保留多轮能力，例如“北京地区，政府单位，不是集中采购目录”“是参与采购活动的供应商”会继续补到上一题。
- 中标/成交公示期质疑场景中，如果用户补充“是参与采购活动的供应商”，回答会直接进入供应商质疑路径，不再重复追问反馈人身份。
- 最终证据上下文默认更短，减少小上下文模型在流式生成时只计算不输出内容的问题。

## 离线配置

```env
ENABLE_LLM_EVIDENCE_RERANK=true
QA_LLM_RERANK_CANDIDATES=12
ENABLE_ANSWER_VALIDATION=true
KB_EMBED_INPUT_LIMIT=900
KB_EMBED_SOURCE_TEXT_LIMIT=1200
QA_CLAUSE_TEXT_LIMIT=650
```

这些能力默认启用，并且全部 fail-open：本地 Ollama 或公司内部 API 不可用时，系统自动回退到原检索顺序和原回答逻辑。

## 已验证

```powershell
cd backend
npm test -- lawQAEvidenceSelection.test.js answerQualityService.test.js offTopicKnowledgeProbe.test.js
npm test -- conversationStateOpenContext.test.js awardNoticeMultiTurn.test.js lawQAEvidenceSelection.test.js
npm test -- answerQualityService.test.js conversationStateOpenContext.test.js offTopicKnowledgeProbe.test.js questionRouterInternalPolicy.test.js policyIntentInternalPolicy.test.js

cd ../frontend
npm run build
```
