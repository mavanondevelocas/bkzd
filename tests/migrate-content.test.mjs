import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  assertUtf8,
  buildEntry,
  buildManifest,
  compareNames,
  isMigratable,
  migrate,
  sha256,
  verify,
} from '../scripts/migrate-content.mjs';

const FIXED_TIME = '2026-10-21T01:41:02.000Z';
const DEFAULT_RAW = path.resolve('content', 'raw');
const DEFAULT_MANIFEST = path.resolve('content', 'manifest.json');

/** Create an isolated temporary workspace with content/raw/. */
async function withTempWorkspace(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'bkzd-migrate-'));
  await mkdir(path.join(dir, 'content', 'raw'), { recursive: true });
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** POSIX-style relative path for manifest entries. */
const posix = (p) => p.split(path.sep).join('/');

test('sha256 matches Node crypto for UTF-8 buffers and strings', () => {
  const text = '2026测试内容 🚀';
  const buffer = Buffer.from(text, 'utf8');
  const expected = createHash('sha256').update(buffer).digest('hex');
  assert.equal(sha256(buffer), expected);
  assert.equal(sha256(text), expected);
  assert.match(expected, /^[0-9a-f]{64}$/u);
});

test('compareNames orders by Unicode code point deterministically', () => {
  const names = ['2026乙.md', '2026甲.md', '2026A.md', '2026a.md'];
  assert.deepEqual([...names].sort(compareNames), [
    '2026A.md',
    '2026a.md',
    '2026乙.md',
    '2026甲.md',
  ]);
  assert.equal(compareNames('same.md', 'same.md'), 0);
});

test('isMigratable accepts only root markdown, excluding project docs', () => {
  assert.equal(isMigratable('2026百度经验：攻略.md'), true);
  assert.equal(isMigratable('一分钟速览：彩票.md'), true);
  assert.equal(isMigratable('README.md'), false);
  assert.equal(isMigratable('CHANGELOG.md'), false);
  assert.equal(isMigratable('notes.txt'), false);
  assert.equal(isMigratable('2026数据.json'), false);
});

test('assertUtf8 accepts valid UTF-8 and rejects invalid byte sequences', () => {
  assert.doesNotThrow(() => assertUtf8(Buffer.from('中文 🚀', 'utf8'), 'ok.md'));
  assert.throws(
    () => assertUtf8(Buffer.from([0xff, 0xfe, 0x80]), 'bad.md'),
    /Invalid UTF-8 content in bad\.md/u,
  );
});

test('buildEntry records original name, path, UTF-8 encoding, bytes and SHA-256', () => {
  const name = '2026样例.md';
  const buffer = Buffer.from('标题\n正文内容', 'utf8');
  const entry = buildEntry(name, buffer);
  assert.deepEqual(entry, {
    originalName: name,
    path: `content/raw/${name}`,
    encoding: 'UTF-8',
    bytes: buffer.length,
    sha256: sha256(buffer),
  });
});

test('migrate moves root markdown into content/raw and writes a valid manifest', async () => {
  await withTempWorkspace(async (dir) => {
    const a = '2026百发百中：快3-平台.md';
    const b = '一分钟速览：大小单双-站点.md';
    const aBytes = Buffer.from('甲\n内容A', 'utf8');
    const bBytes = Buffer.from('乙\n内容B 🚀', 'utf8');
    await writeFile(path.join(dir, a), aBytes);
    await writeFile(path.join(dir, b), bBytes);
    await writeFile(path.join(dir, 'README.md'), '# Project\n');
    await writeFile(path.join(dir, 'CHANGELOG.md'), '# Changelog\n');
    await writeFile(path.join(dir, 'ignore.txt'), 'not markdown');

    const result = await migrate(dir, FIXED_TIME);
    assert.deepEqual(result.moved, [b, a].sort(compareNames));
    assert.equal(result.manifest.count, 2);
    assert.equal(result.manifest.totalBytes, aBytes.length + bBytes.length);
    assert.equal(result.manifest.generatedAt, FIXED_TIME);
    assert.deepEqual(
      result.manifest.files.map((f) => f.originalName),
      [b, a].sort(compareNames),
    );

    // Lossless: moved bytes match originals exactly; project docs untouched.
    assert.deepEqual(await readFile(path.join(dir, 'content', 'raw', a)), aBytes);
    assert.deepEqual(await readFile(path.join(dir, 'content', 'raw', b)), bBytes);
    assert.equal(await readFile(path.join(dir, 'README.md'), 'utf8'), '# Project\n');
    assert.equal(await readFile(path.join(dir, 'CHANGELOG.md'), 'utf8'), '# Changelog\n');

    const manifest = JSON.parse(
      await readFile(path.join(dir, 'content', 'manifest.json'), 'utf8'),
    );
    assert.deepEqual(manifest, result.manifest);
    assert.deepEqual(await verify(manifest, dir), []);
  });
});

test('migrate is idempotent and never overwrites an existing target', async () => {
  await withTempWorkspace(async (dir) => {
    const name = '2026重复.md';
    await writeFile(path.join(dir, name), '根目录版本');
    const first = await migrate(dir, FIXED_TIME);
    assert.equal(first.moved.length, 1);

    const second = await migrate(dir, FIXED_TIME);
    assert.deepEqual(second.moved, []);
    assert.equal(second.manifest.count, 1);
    assert.equal(
      await readFile(path.join(dir, 'content', 'raw', name), 'utf8'),
      '根目录版本',
    );

    await writeFile(path.join(dir, name), '冲突版本');
    await assert.rejects(migrate(dir, FIXED_TIME), /Migration conflict/u);
  });
});

test('buildManifest rejects invalid UTF-8 and ignores non-markdown files', async () => {
  await withTempWorkspace(async (dir) => {
    const raw = path.join(dir, 'content', 'raw');
    await writeFile(path.join(raw, '2026有效.md'), '有效内容', 'utf8');
    await writeFile(path.join(raw, 'notes.txt'), 'ignored', 'utf8');
    const manifest = await buildManifest(dir, FIXED_TIME);
    assert.equal(manifest.count, 1);
    assert.equal(manifest.files[0].originalName, '2026有效.md');

    await writeFile(path.join(raw, '2026损坏.md'), Buffer.from([0xc3, 0x28]));
    await assert.rejects(buildManifest(dir, FIXED_TIME), /Invalid UTF-8/u);
  });
});

test('verify detects missing files, tampering, duplicates and bad metadata', async () => {
  await withTempWorkspace(async (dir) => {
    const raw = path.join(dir, 'content', 'raw');
    const file = path.join(raw, '2026文档.md');
    const content = Buffer.from('完整内容', 'utf8');
    await writeFile(file, content);

    const entry = buildEntry('2026文档.md', content);
    entry.path = posix(path.relative(dir, file));
    const manifest = {
      version: 1,
      generatedAt: FIXED_TIME,
      encoding: 'UTF-8',
      count: 1,
      totalBytes: content.length,
      files: [entry],
    };
    assert.deepEqual(await verify(manifest, dir), []);

    assert.deepEqual(await verify(null, dir), ['manifest.files is not an array']);

    const badEncoding = structuredClone(manifest);
    badEncoding.files[0].encoding = 'GBK';
    assert.deepEqual(await verify(badEncoding, dir), ['metadata mismatch: content/raw/2026文档.md']);

    const badCount = structuredClone(manifest);
    badCount.count = 99;
    assert.match((await verify(badCount, dir))[0], /^count mismatch/u);

    const duplicate = structuredClone(manifest);
    duplicate.count = 2;
    duplicate.files.push({ ...entry });
    assert.ok((await verify(duplicate, dir)).some((e) => e.startsWith('duplicate entry:')));

    await writeFile(file, Buffer.from('被修改了的内容', 'utf8'));
    const errors = await verify(manifest, dir);
    assert.ok(errors.some((e) => e.startsWith('size mismatch:')));
    assert.ok(errors.some((e) => e.startsWith('hash mismatch:')));

    await rm(file);
    assert.ok((await verify(manifest, dir)).some((e) => e.startsWith('missing:')));
  });
});

test('real workspace manifest matches raw content and has no root markdown left', async () => {
  const manifest = JSON.parse(await readFile(DEFAULT_MANIFEST, 'utf8'));
  assert.equal(manifest.encoding, 'UTF-8');
  assert.equal(manifest.version, 1);
  assert.equal(manifest.count, manifest.files.length);
  assert.ok(manifest.count > 0);
  assert.equal(
    manifest.totalBytes,
    manifest.files.reduce((sum, entry) => sum + entry.bytes, 0),
  );
  const names = manifest.files.map((entry) => entry.originalName);
  assert.deepEqual(names, [...names].sort(compareNames));
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(await verify(manifest), []);
  assert.equal((await readFile(path.resolve('README.md'), 'utf8')).startsWith('# '), true);
  assert.equal((await readFile(path.resolve('CHANGELOG.md'), 'utf8')).startsWith('# '), true);
  assert.ok(DEFAULT_RAW.endsWith(path.join('content', 'raw')));
});
