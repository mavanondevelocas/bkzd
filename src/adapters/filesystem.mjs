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
