/**
 * Quality rule evaluators: duplicate title groups, anomalous source pairings,
 * and high-risk promotional phrasing. Each rule returns structured findings
 * without mutating the input index or any archived document.
 */
import {
  normalizeKey,
  sharedTokenCount,
  sourceCategory,
  sourcePlatform,
  tokenize,
  jaccard,
} from './normalize.mjs';

export const RULE_IDS = Object.freeze({
  DUPLICATE_TITLE: 'Q_DUPLICATE_TITLE',
  DUPLICATE_SOURCE_PAIRING: 'Q_DUPLICATE_SOURCE_PAIRING',
  SOURCE_CATEGORY_ANOMALY: 'Q_SOURCE_CATEGORY_ANOMALY',
  SOURCE_GROUP_ANOMALY: 'Q_SOURCE_GROUP_ANOMALY',
  SOURCE_CHANNEL_MISMATCH: 'Q_SOURCE_CHANNEL_MISMATCH',
  RISK_PHRASE: 'Q_RISK_PHRASE',
});

const LOTTERY_TERMS = [
  '彩票', '快3', '快三', '分分彩', '大小单双', '单双', '倍投', '回血',
  '计划', '导师', 'predict', 'pc28', 'pk10', '飞艇', '赛车', '神彩',
];

/**
 * Create a finding builder that assigns deterministic finding identifiers.
 * @param {object} config
 */
export function createFindingFactory(config) {
  let sequence = 0;
  return function finding({ ruleId, category, severity, weight, item, message, evidence = {}, relatedPaths = [] }) {
    sequence += 1;
    return {
      id: `QF-${String(sequence).padStart(5, '0')}`,
      ruleId,
      category,
      severity,
      weight,
      path: item.path,
      fileName: item.fileName,
      idRef: item.id,
      title: item.title,
      normalizedTitle: item.normalizedTitle,
      source: item.source,
      channel: item.channel,
      message,
      evidence,
      relatedPaths: [...new Set(relatedPaths)].sort(),
      status: 'open',
    };
  };
}

/** Sort findings deterministically by path, ruleId, evidence signature, id. */
export function sortFindings(findings) {
  return [...findings].sort((a, b) => {
    const signature = (f) => [
      f.path, f.ruleId, f.category, f.severity, JSON.stringify(f.evidence),
    ].join('\u0000');
    return signature(a).localeCompare(signature(b), 'en')
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
}

/**
 * Evaluate duplicate-title groups and anomalous source pairing inside each group.
 * @param {Array<object>} items
 * @param {object} config
 * @param {ReturnType<typeof createFindingFactory>} makeFinding
 */
export function evaluateDuplicateTitles(items, config, makeFinding) {
  const rule = config.duplicateTitles;
  if (!rule.enabled) return [];
  const opts = config.normalization;
  const buckets = new Map();

  for (const item of items) {
    for (const keyField of rule.titleKeys) {
      const key = normalizeKey(item[keyField], opts);
      if (!key) continue;
      const bucketKey = `${keyField}\u0000${rule.requireSameYear ? String(item.year) : ''}\u0000${key}`;
      if (!buckets.has(bucketKey)) {
        buckets.set(bucketKey, { keyField, key, items: [] });
      }
      buckets.get(bucketKey).items.push(item);
    }
  }

  const findings = [];
  const intra = rule.intraGroupSourcePairing;
  for (const bucket of buckets.values()) {
    if (bucket.items.length < rule.minGroupSize) continue;
    const paths = bucket.items.map((item) => item.path).sort();
    for (const item of bucket.items) {
      findings.push(makeFinding({
        ruleId: RULE_IDS.DUPLICATE_TITLE,
        category: 'duplicate-title',
        severity: rule.severity,
        weight: rule.weight,
        item,
        message: `Duplicate ${bucket.keyField} "${bucket.key}" shared by ${bucket.items.length} document(s)`,
        evidence: { field: bucket.keyField, key: bucket.key, groupSize: bucket.items.length },
        relatedPaths: paths.filter((p) => p !== item.path),
      }));
    }

    if (!intra.enabled || bucket.items.length < 2) continue;
    const pairings = new Map();
    for (let i = 0; i < bucket.items.length; i += 1) {
      for (let j = i + 1; j < bucket.items.length; j += 1) {
        const left = bucket.items[i];
        const right = bucket.items[j];
        const a = tokenize(left.source);
        const b = tokenize(right.source);
        const shared = sharedTokenCount(a, b);
        if (intra.requireSharedToken && shared === 0) continue;
        if (shared > intra.maxSharedTokens) continue;
        for (const [item, other] of [[left, right], [right, left]]) {
          const dedupeKey = `${item.path}\u0000${bucket.key}\u0000${other.path}`;
          pairings.set(dedupeKey, makeFinding({
            ruleId: RULE_IDS.DUPLICATE_SOURCE_PAIRING,
            category: 'anomalous-source-pairing',
            severity: intra.severity,
            weight: intra.weight,
            item,
            message: `Duplicate title pairs unrelated sources "${left.source}" and "${right.source}"`,
            evidence: {
              key: bucket.key,
              field: bucket.keyField,
              pairedSource: other.source,
              sharedTokens: shared,
            },
            relatedPaths: [other.path],
          }));
        }
      }
    }
    findings.push(...pairings.values());
  }
  return findings;
}

/**
 * Evaluate source/channel anomalies: finance-labelled sources publishing
 * lottery promotional content, unexpected source groups, and channel/source
 * brand mismatches.
 * @param {Array<object>} items
 * @param {object} config
 * @param {ReturnType<typeof createFindingFactory>} makeFinding
 */
export function evaluateSourcePairings(items, config, makeFinding) {
  const rule = config.sourcePairings;
  if (!rule.enabled) return [];
  const opts = config.normalization;
  const findings = [];

  for (const item of items) {
    const category = sourceCategory(item.source, rule.anomalousCategories);
    const combined = `${item.title ?? ''} ${item.topic ?? ''}`;
    const lotteryHits = [...new Set(
      LOTTERY_TERMS.filter((term) => combined.toLowerCase().includes(term)),
    )];
    const platform = sourcePlatform(item.source, rule.anomalousCategories);

    if (category && lotteryHits.length > 0) {
      findings.push(makeFinding({
        ruleId: RULE_IDS.SOURCE_CATEGORY_ANOMALY,
        category: rule.anomalousLabel,
        severity: rule.severity,
        weight: rule.weight,
        item,
        message: `Finance-category source "${item.source}" paired with lottery content (${category})`,
        evidence: { category, platform, lotteryTerms: lotteryHits.slice(0, 8) },
      }));
    }

    for (const group of rule.groups) {
      const matchedSource = group.sources.some(
        (prefix) => platform === prefix || platform.startsWith(prefix),
      );
      const matchedCategory = !group.requireCategory || Boolean(category);
      if (!matchedSource || !matchedCategory || lotteryHits.length === 0) continue;
      findings.push(makeFinding({
        ruleId: RULE_IDS.SOURCE_GROUP_ANOMALY,
        category: `source-group:${group.id}`,
        severity: group.severity,
        weight: group.weight,
        item,
        message: `Source group "${group.id}" (${item.source}) paired with lottery content`,
        evidence: { groupId: group.id, platform, category: category ?? null },
      }));
      break;
    }

    const overlap = rule.tokenOverlap;
    if (overlap.enabled && platform) {
      const channelTokens = tokenize(normalizeKey(item.channel, opts));
      const sourceTokens = tokenize(normalizeKey(platform, opts));
      if (channelTokens.length >= overlap.minChannelTokens) {
        const score = jaccard(channelTokens, sourceTokens);
        if (score <= overlap.maxJaccard) {
          findings.push(makeFinding({
            ruleId: RULE_IDS.SOURCE_CHANNEL_MISMATCH,
            category: 'channel-source-mismatch',
            severity: overlap.severity,
            weight: overlap.weight,
            item,
            message: `Channel "${item.channel}" has low lexical overlap with source "${item.source}"`,
            evidence: { platform, jaccard: Number(score.toFixed(4)) },
          }));
        }
      }
    }
  }
  return findings;
}

/**
 * Compile configured risk phrases / regexes and scan configured metadata fields.
 * @param {Array<object>} items
 * @param {object} config
 * @param {ReturnType<typeof createFindingFactory>} makeFinding
 */
export function evaluateRiskPhrases(items, config, makeFinding) {
  const rule = config.riskPhrases;
  if (!rule.enabled) return [];
  const compiled = rule.categories.map((category) => ({
    ...category,
    regexes: (category.patterns ?? []).map((pattern) => new RegExp(pattern, 'iu')),
  }));

  const findings = [];
  for (const item of items) {
    for (const category of compiled) {
      const hits = [];
      for (const field of rule.scope) {
        const text = item[field];
        if (typeof text !== 'string' || !text) continue;
        for (const phrase of category.phrases ?? []) {
          if (text.toLowerCase().includes(phrase.toLowerCase())) {
            hits.push({ field, type: 'phrase', value: phrase });
          }
        }
        for (const regex of category.regexes) {
          const match = regex.exec(text);
          if (match) hits.push({ field, type: 'pattern', value: match[0] });
        }
      }
      if (hits.length === 0) continue;
      findings.push(makeFinding({
        ruleId: RULE_IDS.RISK_PHRASE,
        category: `risk:${category.id}`,
        severity: category.severity,
        weight: category.weight,
        item,
        message: `High-risk promotional expression (${category.label}): ${[...new Set(hits.map((h) => h.value))].join(', ')}`,
        evidence: { label: category.label, hits: hits.slice(0, 12) },
      }));
    }
  }
  return findings;
}

/**
 * Run all configured quality rules over index items.
 * @param {Array<object>} items
 * @param {object} config validated quality rules
 */
export function evaluateAllRules(items, config) {
  if (!Array.isArray(items)) {
    throw new TypeError('evaluateAllRules expects an array of index items');
  }
  const makeFinding = createFindingFactory(config);
  const findings = [
    ...evaluateDuplicateTitles(items, config, makeFinding),
    ...evaluateSourcePairings(items, config, makeFinding),
    ...evaluateRiskPhrases(items, config, makeFinding),
  ];
  const maxFindings = config.limits.maxFindingsPerDocument;
  const counts = new Map();
  const capped = findings.filter((finding) => {
    const count = (counts.get(finding.path) ?? 0) + 1;
    counts.set(finding.path, count);
    return count <= maxFindings;
  });
  return sortFindings(capped).map((finding, index) => ({
    ...finding,
    id: `QF-${String(index + 1).padStart(5, '0')}`,
  }));
}
