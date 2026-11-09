/**
 * Score findings, classify documents for quarantine/manual review, and build
 * the deterministic `content/quality-report.json` payload.
 */
import { compareNames } from '../hash.mjs';
import { sortFindings } from './rules.mjs';

export const REPORT_VERSION = 1;
export const REVIEW_STATUSES = Object.freeze(['open', 'approved', 'rejected', 'escalated']);
export const DISPOSITIONS = Object.freeze(['keep', 'review', 'quarantine']);

/**
 * Score and classify each document based on its findings.
 * @param {Array<object>} items
 * @param {Array<object>} findings
 * @param {object} config validated quality rules
 */
export function classifyDocuments(items, findings, config) {
  const weights = config.scoring.severityWeights;
  const byPath = new Map();
  for (const finding of findings) {
    const score = finding.weight ?? weights[finding.severity] ?? 0;
    const entry = byPath.get(finding.path) ?? {
      score: 0,
      severities: [],
      categories: [],
      ruleIds: [],
      findingIds: [],
    };
    entry.score += score;
    if (!entry.severities.includes(finding.severity)) entry.severities.push(finding.severity);
    if (!entry.categories.includes(finding.category)) entry.categories.push(finding.category);
    if (!entry.ruleIds.includes(finding.ruleId)) entry.ruleIds.push(finding.ruleId);
    entry.findingIds.push(finding.id);
    byPath.set(finding.path, entry);
  }

  const documents = items.map((item) => {
    const entry = byPath.get(item.path) ?? {
      score: 0,
      severities: [],
      categories: [],
      ruleIds: [],
      findingIds: [],
    };
    const disposition = entry.score >= config.scoring.quarantineMinScore
      ? 'quarantine'
      : entry.score >= config.scoring.reviewMinScore
        ? 'review'
        : 'keep';
    return {
      path: item.path,
      fileName: item.fileName,
      id: item.id,
      title: item.title,
      normalizedTitle: item.normalizedTitle,
      source: item.source,
      channel: item.channel,
      score: entry.score,
      severity: entry.severities.includes('critical')
        ? 'critical'
        : entry.severities.includes('warning')
          ? 'warning'
          : entry.severities.length
            ? 'info'
            : 'none',
      disposition,
      categories: entry.categories.sort(compareNames),
      ruleIds: entry.ruleIds.sort(compareNames),
      findingIds: entry.findingIds,
      sha256: item.sha256,
      review: {
        status: disposition === 'keep' ? 'approved' : 'open',
        reviewer: null,
        note: '',
        decidedAt: null,
      },
    };
  });
  return documents.sort((a, b) => compareNames(a.path, b.path));
}

/** Summarise counts grouped by a key. */
function countBy(entries, keyFn) {
  const counts = {};
  for (const entry of entries) {
    for (const value of keyFn(entry)) {
      counts[value] = (counts[value] ?? 0) + 1;
    }
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([a, ca], [b, cb]) => (cb - ca) || compareNames(a, b)),
  );
}

/**
 * Build the complete quality report payload, preserving prior manual review
 * decisions when `previousReport` is supplied.
 * @param {object} args
 */
export function buildQualityReport({
  items,
  findings,
  config,
  generatedAt,
  indexGeneratedAt = null,
  previousReport = null,
  rulesPath = 'config/quality-rules.json',
}) {
  const sortedFindings = sortFindings(findings);
  const documents = classifyDocuments(items, sortedFindings, config);
  const priorDecisions = new Map();
  for (const doc of previousReport?.documents ?? []) {
    if (doc.review && doc.review.status !== 'open') {
      priorDecisions.set(doc.path, structuredClone(doc.review));
    }
  }
  for (const doc of documents) {
    const prior = priorDecisions.get(doc.path);
    if (prior && doc.disposition !== 'keep') doc.review = prior;
  }

  const byDisposition = countBy(documents, (doc) => [doc.disposition]);
  const bySeverity = countBy(documents, (doc) => [doc.severity]);
  const byCategory = countBy(sortedFindings, (f) => [f.category]);

  return {
    version: REPORT_VERSION,
    generatedAt,
    rulesPath,
    configVersion: config.version,
    sourceIndex: config.paths.index,
    sourceIndexGeneratedAt: indexGeneratedAt,
    encoding: 'UTF-8',
    summary: {
      documents: documents.length,
      findings: sortedFindings.length,
      byDisposition,
      bySeverity,
      byCategory,
      quarantineCandidates: byDisposition.quarantine ?? 0,
      reviewCandidates: byDisposition.review ?? 0,
      reviewed: documents.filter((doc) => doc.review.status !== 'open').length,
    },
    thresholds: {
      quarantineMinScore: config.scoring.quarantineMinScore,
      reviewMinScore: config.scoring.reviewMinScore,
    },
    documents,
    findings: sortedFindings,
    quarantineList: documents
      .filter((doc) => doc.disposition === 'quarantine')
      .map((doc) => ({ path: doc.path, score: doc.score, categories: doc.categories })),
    reviewQueue: documents
      .filter((doc) => doc.disposition === 'review' || doc.disposition === 'quarantine')
      .map((doc) => ({
        path: doc.path,
        disposition: doc.disposition,
        status: doc.review.status,
        score: doc.score,
        categories: doc.categories,
      })),
  };
}

/** Human-readable summary for CLI output. */
export function formatQualitySummary(report, writtenPaths = []) {
  const { summary } = report;
  const lines = [
    `Quality check: ${summary.documents} document(s), ${summary.findings} finding(s).`,
    `Quarantine: ${summary.quarantineCandidates}, review: ${summary.reviewCandidates}, keep: ${summary.byDisposition.keep ?? 0}.`,
    `By category: ${Object.entries(summary.byCategory).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}.`,
  ];
  for (const path of writtenPaths) lines.push(`Wrote ${path}`);
  return lines.join('\n');
}

/** Verify status values used by the manual review workflow. */
export function assertReviewStatus(status) {
  if (!REVIEW_STATUSES.includes(status)) {
    throw new Error(`Invalid review status: ${String(status)}; expected ${REVIEW_STATUSES.join(', ')}`);
  }
  return status;
}
