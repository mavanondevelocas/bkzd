/**
 * Stage 3 (validate): enforce manifest integrity, UTF-8 decoding, hash/size
 * agreement and stable identifiers before records enter the index.
 */
import { assertUtf8, sha256 } from '../hash.mjs';

/** Validate manifest-level invariants up front (order, duplicates, limits). */
