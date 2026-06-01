/**
 * BM25 检索器
 * 
 * 纯 JavaScript 实现 BM25 算法，用于法规条款的全文检索
 * 无外部依赖，处理 ~500 条中小规模数据毫秒级响应
 */

class BM25Retriever {
  constructor(options = {}) {
    this.k1 = options.k1 || 1.5;   // 词频饱和参数
    this.b = options.b || 0.75;    // 文档长度归一化参数
    this.docs = [];                 // 文档列表
    this.docCount = 0;             // 文档总数
    this.avgDocLen = 0;            // 平均文档长度
    this.invertedIndex = new Map(); // 倒排索引: term → { docIndex, termFreq }
    this.initialized = false;
  }

  /**
   * 中文简单分词
   * 对中文按字/词混合切分，英文按空格
   */
  tokenize(text) {
    if (!text) return [];
    
    // 1. 提取所有中文词（2-6字滑动窗口 + 单字）
    const chineseTokens = new Set();
    const chars = text.match(/[\u4e00-\u9fa5]/g) || [];
    
    // 提取2-4字词组（最重要的粒度）
    for (let len = 4; len >= 2; len--) {
      for (let i = 0; i <= chars.length - len; i++) {
        chineseTokens.add(chars.slice(i, i + len).join(''));
      }
    }
    // 也保留单字
    for (const ch of chars) {
      if (ch.length > 0) chineseTokens.add(ch);
    }
    
    // 2. 提取英文/数字词
    const englishTokens = text.match(/[a-zA-Z0-9]+/g) || [];
    
    return [...chineseTokens, ...englishTokens];
  }

  /**
   * 构建索引
   * @param {Array<{id: string, text: string, metadata?: object}>} docs
   */
  buildIndex(docs) {
    if (!docs || docs.length === 0) {
      console.warn('[BM25] 没有文档可索引');
      return;
    }
    
    this.docs = docs;
    this.docCount = docs.length;
    this.invertedIndex.clear();
    
    // 计算文档长度和平均长度
    let totalLen = 0;
    const docLengths = [];
    
    for (let i = 0; i < docs.length; i++) {
      const tokens = this.tokenize(docs[i].text);
      docLengths.push(tokens.length);
      totalLen += tokens.length;
      
      // 构建倒排索引
      const termFreqMap = new Map();
      for (const token of tokens) {
        termFreqMap.set(token, (termFreqMap.get(token) || 0) + 1);
      }
      
      for (const [term, freq] of termFreqMap) {
        if (!this.invertedIndex.has(term)) {
          this.invertedIndex.set(term, []);
        }
        this.invertedIndex.get(term).push({ docIndex: i, termFreq: freq });
      }
    }
    
    this.avgDocLen = this.docCount > 0 ? totalLen / this.docCount : 0;
    this.initialized = true;
    
    console.log(`[BM25] 索引构建完成: ${this.docCount} 文档, ${this.invertedIndex.size} 唯一词项, avgLen=${this.avgDocLen.toFixed(1)}`);
  }

  /**
   * 计算 BM25 分数
   */
  score(queryTokens, docIndex) {
    const doc = this.docs[docIndex];
    if (!doc) return 0;
    
    const docLen = this.tokenize(doc.text).length;
    let score = 0;
    
    for (const token of queryTokens) {
      const postings = this.invertedIndex.get(token);
      if (!postings) continue;
      
      // IDF: 包含该词的文档数
      const df = postings.length;
      const idf = Math.log(1 + (this.docCount - df + 0.5) / (df + 0.5));
      
      // 当前文档的词频
      const posting = postings.find(p => p.docIndex === docIndex);
      const tf = posting ? posting.termFreq : 0;
      
      if (tf === 0) continue;
      
      // BM25 公式
      const numerator = tf * (this.k1 + 1);
      const denominator = tf + this.k1 * (1 - this.b + this.b * (docLen / this.avgDocLen));
      score += idf * (numerator / denominator);
    }
    
    return score;
  }

  /**
   * 检索
   * @param {string} query - 查询文本
   * @param {number} topN - 返回 top N 结果
   * @returns {Array<{doc: object, score: number, rank: number}>}
   */
  search(query, topN = 10, options = {}) {
    if (!this.initialized) {
      console.warn('[BM25] 索引未初始化，请先调用 buildIndex');
      return [];
    }
    
    const queryTokens = this.tokenize(query);
    if (queryTokens.length === 0) return [];

    const candidateDocIds = options.candidateDocIds ? new Set(options.candidateDocIds) : null;
    const candidateParentIds = options.candidateParentIds ? new Set(options.candidateParentIds) : null;
    const hasCandidateFilter = Boolean(candidateDocIds?.size || candidateParentIds?.size);
    
    // 计算每个文档的 BM25 分数
    const scores = [];
    for (let i = 0; i < this.docCount; i++) {
      const doc = this.docs[i];
      if (hasCandidateFilter) {
        const parentId = doc?.metadata?.parentId;
        if (!candidateDocIds?.has(doc?.id) && !candidateParentIds?.has(parentId)) {
          continue;
        }
      }

      const s = this.score(queryTokens, i);
      if (s > 0) {
        scores.push({ doc, score: s, rank: 0 });
      }
    }
    
    // 按分数降序排列
    scores.sort((a, b) => b.score - a.score);
    
    // 标记排名
    scores.forEach((s, idx) => { s.rank = idx + 1; });
    
    const result = scores.slice(0, topN);
    
    console.log(`[BM25] 查询 "${query.substring(0, 30)}" 返回 ${result.length} 条结果`);
    if (result.length > 0) {
      console.log(`[BM25] top1: "${result[0].doc.text.substring(0, 50)}..." score=${result[0].score.toFixed(3)}`);
    }
    
    return result;
  }

  /**
   * 获取索引统计
   */
  stats() {
    return {
      docCount: this.docCount,
      termCount: this.invertedIndex.size,
      avgDocLen: this.avgDocLen,
      initialized: this.initialized
    };
  }
}

export default BM25Retriever;
