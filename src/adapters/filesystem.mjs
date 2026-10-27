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
