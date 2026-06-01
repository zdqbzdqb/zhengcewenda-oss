const SPECIAL_FLAG_TERMS = Object.freeze({
  urgent: ['紧急', '急需', '应急', '抢险', '救灾', '突发', '立即', '马上'],
  singleSource: ['单一来源', '唯一供应商', '只能从', '独家', '专利', '不可替代'],
  imported: ['进口', '境外', '国外', '海外'],
  confidential: ['涉密', '保密', '秘密', '机密', '绝密']
});

const SPECIAL_KEYWORD_PATTERN = /紧急|急需|应急|抢险|救灾|突发|立即|马上|单一来源|唯一供应商|只能从|独家|专利|不可替代|进口|境外|国外|海外|涉密|保密|秘密|机密|绝密/;
const SPECIAL_KEYWORD_RE = /紧急|急需|应急|抢险|救灾|突发|立即|马上|单一来源|唯一供应商|只能从|独家|专利|不可替代|进口|境外|国外|海外|涉密|保密|秘密|机密|绝密/g;
const SEGMENT_NEGATION_WORD_RE = '(?:无|没有|不含|不包括|不存在|不涉及|未涉及|非|不是|无需|不需要|不属于|排除|暂不考虑)';
const NEGATION_WORD_RE = '(?:无|没有|不|不含|不包括|不存在|不涉及|未涉及|非|不是|无需|不需要|不属于|排除|暂不考虑)';
const CLAUSE_BREAK_RE = /[。！？；;\n]/;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countSpecialTerms(text) {
  const matches = text.match(SPECIAL_KEYWORD_RE);
  return matches ? new Set(matches).size : 0;
}

function getNegatedSegments(text) {
  const value = String(text || '');
  const segments = [];
  let start = -1;

  for (let index = 0; index < value.length; index += 1) {
    const rest = value.slice(index);
    if (rest.match(new RegExp(`^${SEGMENT_NEGATION_WORD_RE}`))) start = index;

    if (start >= 0 && CLAUSE_BREAK_RE.test(value[index])) {
      segments.push(value.slice(start, index));
      start = -1;
    }
  }

  if (start >= 0) segments.push(value.slice(start));
  return segments.filter(segment =>
    SPECIAL_KEYWORD_PATTERN.test(segment) &&
    (/特殊|情形|情况|事项|因素|需求|要求/.test(segment) || countSpecialTerms(segment) >= 2)
  );
}

export function isSpecialFlagNegated(text, flag) {
  const value = String(text || '');
  const terms = SPECIAL_FLAG_TERMS[flag] || [];
  if (!terms.length) return false;

  const directPatterns = terms.map(term =>
    new RegExp(`${NEGATION_WORD_RE}[\\s　、,，的]*${escapeRegExp(term)}`)
  );
  if (directPatterns.some(pattern => pattern.test(value))) return true;

  return getNegatedSegments(value).some(segment =>
    terms.some(term => segment.includes(term))
  );
}

export function hasAffirmedSpecialFlag(text, flag, positivePattern) {
  const value = String(text || '');
  return positivePattern.test(value) && !isSpecialFlagNegated(value, flag);
}

export function maskNegatedSpecialFlagSegments(text) {
  let value = String(text || '');

  for (const segment of getNegatedSegments(value)) {
    value = value.replace(segment, '无特殊情形');
  }

  for (const terms of Object.values(SPECIAL_FLAG_TERMS)) {
    for (const term of terms) {
      const pattern = new RegExp(`${NEGATION_WORD_RE}[\\s　、,，的]*${escapeRegExp(term)}`, 'g');
      value = value.replace(pattern, '无特殊情形');
    }
  }

  return value;
}

export default {
  hasAffirmedSpecialFlag,
  isSpecialFlagNegated,
  maskNegatedSpecialFlagSegments
};
