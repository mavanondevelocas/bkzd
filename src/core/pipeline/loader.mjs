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
export async function loadManifest(fs, manifestPath) {
  if (!fs || typeof fs.readFile !== 'function') {
    throw new TypeError('Loader requires a filesystem adapter');
  }
  if (!fs.exists(manifestPath)) {
    throw new Error(`Missing manifest: ${manifestPath}`);
  }
  let parsed;
  try {
    parsed = JSON.parse((await fs.readFile(manifestPath)).toString('utf8'));
  } catch (error) {
    throw new Error(`Invalid JSON in manifest ${manifestPath}: ${error.message}`);
  }
  if (!parsed || !Array.isArray(parsed.files)) {
    throw new Error(`Invalid manifest: files array is required in ${manifestPath}`);
  }
  return parsed;
}

/**
 * Read a document body strictly as UTF-8, preserving raw bytes for validation.
 * @param {FileSystemAdapter} fs
 * @param {{ path: string }} entry
 */
export async function loadDocument(fs, entry) {
  const data = await fs.readFile(entry.path);
  if (!Buffer.isBuffer(data)) {
    throw new TypeError(`Filesystem adapter must return a Buffer for ${entry.path}`);
  }
  const text = assertUtf8(data, entry.path);
  return { buffer: data, text };
}
