/**
 * Stage 5 (report): serialize index/check/list outputs deterministically and
 * format human-readable console summaries.
 */
import { compareNames } from '../hash.mjs';

/** Serialize a JSON payload with stable indentation and trailing newline. */
export function serializeJson(data, config = {}) {
  const indent = config.output?.indent ?? 2;
  const trailingNewline = config.output?.trailingNewline !== false;
  return `${JSON.stringify(data, null, indent)}${trailingNewline ? '\n' : ''}`;
}

/** Build the deterministic text output for the `list` command. */
export function formatList(index, options = {}) {
  const format = options.format ?? 'table';
  const items = [...index.items];
  if (!['table', 'paths', 'json'].includes(format)) {
    throw new Error(`Unsupported list format: ${format}`);
  }
  if (format === 'json') return serializeJson(index, options.config);
  if (format === 'paths') return items.map((item) => item.path).join('\n');

  const rows = items.map((item) => ({
    id: item.id,
    year: item.year ?? 'unknown',
    channel: item.channel,
    source: item.source,
    path: item.path,
  }));
  const widths = {
    year: Math.max('YEAR'.length, ...rows.map((r) => String(r.year).length)),
    channel: Math.max('CHANNEL'.length, ...rows.map((r) => [...r.channel].length)),
    source: Math.max('SOURCE'.length, ...rows.map((r) => [...r.source].length)),
  };
  const header = [
    'YEAR'.padEnd(widths.year),
    'CHANNEL'.padEnd(widths.channel),
    'SOURCE'.padEnd(widths.source),
    'PATH',
  ].join('  ');
  const lines = rows.map((r) => [
    String(r.year).padEnd(widths.year),
    r.channel.padEnd(widths.channel),
    r.source.padEnd(widths.source),
    r.path,
  ].join('  '));
  return [header, ...lines].join('\n');
}

/** Build a concise, deterministic summary for `build` and `check`. */
export function formatSummary(index, command) {
  const label = command === 'check' ? 'Checked' : 'Indexed';
  const lines = [
    `${label} ${index.count} document(s), skipped ${index.skipped} diagnostic(s).`,
    `Facets: ${Object.keys(index.facets.years).length} year(s), ` +
      `${Object.keys(index.facets.channels).length} channel(s), ` +
      `${Object.keys(index.facets.sources).length} source(s).`,
  ];
  for (const diagnostic of index.diagnostics.slice(0, 5)) {
    lines.push(`  - ${diagnostic.path}: ${diagnostic.reason}`);
  }
  if (index.diagnostics.length > 5) {
    lines.push(`  ... and ${index.diagnostics.length - 5} more diagnostic(s)`);
  }
  return lines.join('\n');
}

/** Build a deterministic human-readable report for a failed check. */
export function formatCheckFailure(differences) {
  return [
    `content/index.json is out of date (${differences.length} difference(s)):`,
    ...differences.map((diff) => `  - ${diff}`),
    'Run "node src/cli/index.mjs build" to regenerate it.',
  ].join('\n');
}

/** Compare two index objects field-by-field to produce stable diff messages. */
export function describeIndexDifferences(expected, actual) {
  if (!actual || typeof actual !== 'object') return ['index file is missing or not an object'];
  const differences = [];
  for (const key of Object.keys(expected).filter((k) => k !== 'generatedAt')) {
    if (JSON.stringify(expected[key]) !== JSON.stringify(actual[key])) {
      differences.push(`${key} differs`);
    }
  }
  return differences.sort(compareNames);
}

/** Render `check` command output. */
export function formatCheckReport(index, differences = []) {
  return differences.length ? formatCheckFailure(differences) : formatSummary(index, 'check');
}
