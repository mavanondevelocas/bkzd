/**
 * Build schema-conformant metadata records for archived documents.
 */
import { slugify } from '../normalize/text.mjs';
import { composeTitle, parseFileName } from './filename.mjs';
import { resolveTitle } from './title.mjs';

export const SCHEMA_VERSION = 1;
export const ENCODING = 'UTF-8';
export const SOURCE_DOCUMENT = 'content/manifest.json';

/** @typedef {import('./filename.mjs').FileNameParts} FileNameParts */

/**
 * Build a metadata record from a manifest file entry and its decoded body.
 * @param {{ originalName: string, path: string, bytes: number, sha256: string, encoding?: string }} entry
 * @param {string} body
 */
