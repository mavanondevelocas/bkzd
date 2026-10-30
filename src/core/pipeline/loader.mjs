/**
 * Stage 1 (load): read the manifest and raw document bodies through the
 * filesystem adapter only. No parsing or hashing happens here.
 */
import { assertUtf8 } from '../hash.mjs';

/**
 * @typedef {import('../../adapters/filesystem.mjs').FileSystemAdapter} FileSystemAdapter
 */

/**
 * @param {FileSystemAdapter} fs
 * @param {string} manifestPath
 */
