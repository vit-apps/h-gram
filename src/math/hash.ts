/**
 * Seed hashing for deterministic exercises (math-expert, M1).
 * FNV-1a over UTF-16 code units, then the murmur3 finalizer for avalanche. Only Math.imul and
 * unsigned shifts: the same value on every engine and platform.
 */

/** A 32-bit unsigned seed from a string (e.g. itemId + nightDay). Deterministic across runs and platforms. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
