/**
 * Filesystem adapters. All adapters expose the same async contract:
 *   exists(relPath) -> boolean
 *   readFile(relPath) -> Buffer
 *   readDir(relPath) -> string[] (sorted by Unicode code point)
 *   writeFile(relPath, data) -> void
 *   makeDir(relPath) -> void
 * Paths are always repository-relative POSIX strings; adapters reject traversal.
 */
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { compareNames } from '../core/hash.mjs';

const POSIX_SEPARATOR = '/';

/**
 * Validate a repository-relative POSIX path and resolve it under `root`.
 * @param {string} root
 * @param {string} relPath
 */
export function resolveSafePath(root, relPath) {
  if (typeof root !== 'string' || !root.trim()) {
    throw new TypeError('Filesystem adapter requires a non-empty root path');
  }
  if (typeof relPath !== 'string' || !relPath.length) {
    throw new TypeError('Filesystem path must be a non-empty string');
  }
  if (relPath.includes('\\') || relPath.startsWith('/') || /^[A-Za-z]:/u.test(relPath)) {
    throw new Error(`Unsafe filesystem path: ${relPath}`);
  }
  const segments = relPath.split(POSIX_SEPARATOR);
  if (segments.some((segment) => segment === '..' || segment === '.')) {
    throw new Error(`Unsafe filesystem path: ${relPath}`);
  }
  return path.resolve(root, ...segments);
}

/**
 * Node.js filesystem adapter rooted at a workspace directory.
 * @param {string} root
 */
export function createNodeFileSystem(root) {
  if (typeof root !== 'string' || !root.trim()) {
    throw new TypeError('createNodeFileSystem requires a root directory');
  }
  const absRoot = path.resolve(root);

  return {
    kind: 'node-fs',
    root: absRoot,
    exists(relPath) {
      return existsSync(resolveSafePath(absRoot, relPath));
    },
    async readFile(relPath) {
      return readFile(resolveSafePath(absRoot, relPath));
    },
    async readDir(relPath) {
      const dirents = await readdir(resolveSafePath(absRoot, relPath), { withFileTypes: true });
      return dirents
        .filter((dirent) => dirent.isFile())
        .map((dirent) => dirent.name)
        .sort(compareNames);
    },
    async writeFile(relPath, data) {
      const target = resolveSafePath(absRoot, relPath);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, data);
    },
    async makeDir(relPath) {
      await mkdir(resolveSafePath(absRoot, relPath), { recursive: true });
    },
  };
}

/**
 * In-memory filesystem adapter for tests and deterministic dry runs.
 * @param {Record<string, Buffer | string>} [initialFiles] keyed by POSIX relative path
 */
export function createMemoryFileSystem(initialFiles = {}) {
  if (!initialFiles || typeof initialFiles !== 'object' || Array.isArray(initialFiles)) {
    throw new TypeError('createMemoryFileSystem expects a file map');
  }
  /** @type {Map<string, Buffer>} */
  const files = new Map();
  /** @type {Set<string>} */
  const dirs = new Set(['']);

  const toBuffer = (value, label) => {
    if (Buffer.isBuffer(value)) return Buffer.from(value);
    if (typeof value === 'string') return Buffer.from(value, 'utf8');
    throw new TypeError(`Memory file "${label}" must be a Buffer or string`);
  };

  for (const [name, value] of Object.entries(initialFiles)) {
    const resolved = resolveSafePath('/virtual', name);
    const relPath = path.relative('/virtual', resolved).split(path.sep).join(POSIX_SEPARATOR);
    files.set(relPath, toBuffer(value, name));
    const segments = relPath.split(POSIX_SEPARATOR);
    for (let i = 1; i < segments.length; i += 1) {
      dirs.add(segments.slice(0, i).join(POSIX_SEPARATOR));
    }
  }

  const parentDirsOf = (relPath) => {
    const segments = relPath.split(POSIX_SEPARATOR);
    const result = [];
    for (let i = 1; i < segments.length; i += 1) {
      result.push(segments.slice(0, i).join(POSIX_SEPARATOR));
    }
    return result;
  };

  return {
    kind: 'memory-fs',
    root: '/virtual',
    exists(relPath) {
      const resolved = resolveSafePath('/virtual', relPath);
      const rel = path.relative('/virtual', resolved).split(path.sep).join(POSIX_SEPARATOR);
      return files.has(rel) || dirs.has(rel);
    },
    async readFile(relPath) {
      const resolved = resolveSafePath('/virtual', relPath);
      const rel = path.relative('/virtual', resolved).split(path.sep).join(POSIX_SEPARATOR);
      const data = files.get(rel);
      if (!data) {
        const error = new Error(`ENOENT: no such file: ${rel}`);
        error.code = 'ENOENT';
        throw error;
      }
      return Buffer.from(data);
    },
    async readDir(relPath) {
      const resolved = resolveSafePath('/virtual', relPath || '');
      const dir = path.relative('/virtual', resolved).split(path.sep).join(POSIX_SEPARATOR);
      if (dir && !dirs.has(dir)) {
        const error = new Error(`ENOENT: no such directory: ${dir}`);
        error.code = 'ENOENT';
        throw error;
      }
      const prefix = dir ? `${dir}${POSIX_SEPARATOR}` : '';
      const names = [];
      for (const rel of files.keys()) {
        if (!rel.startsWith(prefix)) continue;
        const rest = rel.slice(prefix.length);
        if (rest && !rest.includes(POSIX_SEPARATOR)) names.push(rest);
      }
      return names.sort(compareNames);
    },
    async writeFile(relPath, data) {
      const resolved = resolveSafePath('/virtual', relPath);
      const rel = path.relative('/virtual', resolved).split(path.sep).join(POSIX_SEPARATOR);
      for (const dir of parentDirsOf(rel)) dirs.add(dir);
      files.set(rel, toBuffer(data, rel));
    },
    async makeDir(relPath) {
      const resolved = resolveSafePath('/virtual', relPath || '');
      const dir = path.relative('/virtual', resolved).split(path.sep).join(POSIX_SEPARATOR);
      for (const part of dir.split(POSIX_SEPARATOR)) {
        if (part) dirs.add(part);
      }
      if (dir) dirs.add(dir);
    },
    /** Snapshot of written files for assertions. */
    snapshot() {
      return Object.fromEntries([...files.entries()].sort(([a], [b]) => compareNames(a, b)));
    },
  };
}
