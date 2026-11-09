/**
 * Quarantine and manual-review workflow.
 * Quarantine entries are markdown copies with a YAML front-matter audit header;
 * originals under content/raw/ are read-only and are never modified or deleted.
 */
import { basename } from 'node:path';

import { ERROR_CODES } from '../errors/codes.mjs';
import { PipelineError } from '../errors/structured-error.mjs';
import { serializeJson } from '../pipeline/report.mjs';
import { assertReviewStatus, REVIEW_STATUSES } from './report.mjs';

export const QUARANTINE_VERSION = 1;
const FRONTMATTER_LINE_LIMIT = 4000;

/**
 * Build the markdown copy placed in content/quarantine/ for a flagged document.
 * @param {object} doc classified document
 * @param {object} findingContext findings for this document
 * @param {string} sourceBody raw document text
 */
export function renderQuarantineCopy(doc, findingContext, sourceBody) {
  if (doc.disposition !== 'quarantine') {
    throw new Error(`Document is not quarantined: ${doc.path}`);
  }
  if (typeof sourceBody !== 'string') {
    throw new TypeError('renderQuarantineCopy expects the raw document body');
  }
  const escape = (text) => JSON.stringify(String(text ?? ''));
  const frontmatter = [
    '---',
    'bkzd_quarantine: true',
    `version: ${QUARANTINE_VERSION}`,
    `originalPath: ${escape(doc.path)}`,
    `originalSha256: ${escape(doc.sha256)}`,
    `score: ${doc.score}`,
    `severity: ${escape(doc.severity)}`,
    `disposition: ${escape(doc.disposition)}`,
    `categories: ${JSON.stringify(doc.categories)}`,
    `ruleIds: ${JSON.stringify(doc.ruleIds)}`,
    `reviewStatus: ${escape(doc.review.status)}`,
    'notice: "只读副本，仅供人工复核；原始归档未修改或删除。"',
    '---',
    '',
  ].join('\n');
  const header = [
    `> [BKZD 隔离清单] 原件：\`${doc.path}\` | 得分：${doc.score} | 分类：${doc.categories.join(', ') || 'none'}`,
    `> 命中规则：${doc.ruleIds.join(', ') || 'none'} | 复核状态：${doc.review.status}`,
    '',
    `<!-- findings: ${findingContext.map((f) => `${f.ruleId}:${f.category}`).join('; ')} -->`,
    '',
  ].join('\n');
  return `${frontmatter}${header}${sourceBody}`;
}

/**
 * Write quarantine markdown copies plus the standalone review queue JSON.
 * Existing copies are refreshed only when their content changes; unrelated
 * files inside the quarantine directory are never deleted.
 *
 * @param {object} args
 */
export async function writeQuarantineArtifacts({
  fs,
  config,
  report,
  readRawBody,
  existingReviewState = {},
}) {
  const dir = config.paths.quarantineDir;
  await fs.makeDir(dir);

  const candidates = report.quarantineList;
  if (candidates.length > config.limits.maxQuarantineFiles) {
    throw new PipelineError(
      `Quarantine count ${candidates.length} exceeds limit ${config.limits.maxQuarantineFiles}`,
      { code: ERROR_CODES.OUTPUT_INVALID, context: { stage: 'quarantine' } },
    );
  }

  const queue = [];
  const written = [];
  const findingsByPath = new Map();
  for (const finding of report.findings) {
    if (!findingsByPath.has(finding.path)) findingsByPath.set(finding.path, []);
    findingsByPath.get(finding.path).push(finding);
  }
  const docsByPath = new Map(report.documents.map((doc) => [doc.path, doc]));

  for (const candidate of candidates) {
    const doc = docsByPath.get(candidate.path);
    if (!doc) continue;
    const name = basename(doc.path);
    const copyPath = `${dir}/${name}`;
    const body = await readRawBody(doc.path);
    const content = renderQuarantineCopy(doc, findingsByPath.get(doc.path) ?? [], body);
    const previous = fs.exists(copyPath) ? (await fs.readFile(copyPath)).toString('utf8') : null;
    if (previous !== content) {
      await fs.writeFile(copyPath, content);
      written.push(copyPath);
    }
    const manual = existingReviewState[doc.path] ?? {};
    const status = manual.status && REVIEW_STATUSES.includes(manual.status)
      ? manual.status
      : doc.review.status;
    queue.push({
      path: doc.path,
      quarantineCopy: copyPath,
      originalSha256: doc.sha256,
      score: doc.score,
      severity: doc.severity,
      categories: doc.categories,
      ruleIds: doc.ruleIds,
      status,
      reviewer: manual.reviewer ?? doc.review.reviewer,
      note: manual.note ?? doc.review.note,
      decidedAt: manual.decidedAt ?? doc.review.decidedAt,
      findingIds: doc.findingIds,
    });
  }

  queue.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const queuePayload = {
    version: QUARANTINE_VERSION,
    generatedAt: report.generatedAt,
    encoding: 'UTF-8',
    sourceReport: config.paths.report,
    description: '人工复核队列：仅记录隔离副本与复核决定，原始归档 content/raw/ 保持不变。',
    count: queue.length,
    allowedStatuses: REVIEW_STATUSES,
    items: queue,
  };
  const queueJson = serializeJson(queuePayload, config);
  if (!fs.exists(config.paths.reviewQueue)
    || (await fs.readFile(config.paths.reviewQueue)).toString('utf8') !== queueJson) {
    await fs.writeFile(config.paths.reviewQueue, queueJson);
    written.push(config.paths.reviewQueue);
  }
  return { queue: queuePayload, written };
}

/**
 * Apply a manual review decision to an existing quality report and review queue.
 * @param {object} args
 */
export async function applyReviewDecision({
  fs,
  config,
  path: docPath,
  status,
  reviewer = '',
  note = '',
  decidedAt,
}) {
  assertReviewStatus(status);
  if (typeof docPath !== 'string' || !docPath.startsWith('content/raw/') || docPath.includes('..')) {
    throw new PipelineError(`Invalid document path for review: ${String(docPath)}`, {
      code: ERROR_CODES.PATH_INVALID,
      context: { stage: 'review', field: 'path' },
    });
  }
  if (!fs.exists(config.paths.report)) {
    throw new PipelineError(`Missing quality report: ${config.paths.report}`, {
      code: ERROR_CODES.FILE_MISSING,
      context: { stage: 'review', field: 'report' },
    });
  }
  const report = JSON.parse((await fs.readFile(config.paths.report)).toString('utf8'));
  const doc = (report.documents ?? []).find((entry) => entry.path === docPath);
  if (!doc) {
    throw new PipelineError(`Document not found in quality report: ${docPath}`, {
      code: ERROR_CODES.FIELD_INVALID,
      context: { stage: 'review', field: 'path' },
    });
  }
  const timestamp = decidedAt ?? new Date().toISOString();
  doc.review = { status, reviewer: String(reviewer), note: String(note), decidedAt: timestamp };
  for (const entry of report.reviewQueue ?? []) {
    if (entry.path === docPath) {
      entry.status = status;
      entry.reviewer = doc.review.reviewer;
      entry.note = doc.review.note;
      entry.decidedAt = timestamp;
    }
  }
  report.summary.reviewed = report.documents.filter((d) => d.review.status !== 'open').length;
  await fs.writeFile(config.paths.report, serializeJson(report, config));

  const written = [config.paths.report];
  if (fs.exists(config.paths.reviewQueue)) {
    const queue = JSON.parse((await fs.readFile(config.paths.reviewQueue)).toString('utf8'));
    for (const entry of queue.items ?? []) {
      if (entry.path === docPath) {
        entry.status = status;
        entry.reviewer = doc.review.reviewer;
        entry.note = doc.review.note;
        entry.decidedAt = timestamp;
      }
    }
    await fs.writeFile(config.paths.reviewQueue, serializeJson(queue, config));
    written.push(config.paths.reviewQueue);
  }
  return { report, document: doc, written };
}

/** Guard against absurdly large header fields when reviewing custom copies. */
export function assertFrontmatterSafe(body) {
  if (typeof body !== 'string' || body.length > FRONTMATTER_LINE_LIMIT * 100) {
    throw new Error('Quarantine copy body is invalid or too large');
  }
  return true;
}
