/**
 * A dependency-free checksum for policy and weights identity.
 *
 * It is an FNV-1a 32-bit digest, not a cryptographic hash: the job is to make a
 * silent change of weights or policy visible in a stamp and to key the scheduler
 * cache, not to resist an attacker. It must run unchanged in Metro (the app
 * bundle), in Node (tests, CI) and in a static export, so `node:crypto` is not
 * available here.
 */

/** Deterministic JSON: object keys sorted, arrays kept in order. */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function fnv1a(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function checksumOf(value: unknown): string {
  return fnv1a(canonicalJson(value));
}
