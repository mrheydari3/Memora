/**
 * Model identity and weights provenance.
 *
 * The identity stored on a record is short — five tokens — because it is
 * written per word. The full provenance (source, id, checksum, count, library
 * build) is reported once by `parameterSets()` and by diagnostics, so a record
 * can be traced back to exact weights without carrying them.
 *
 * The checksum is taken from the weights the scheduler actually reported at
 * boot, not from a constant in this file. A `ts-fsrs` upgrade that changes the
 * shipped set therefore changes every new record's stamp, and a custom set whose
 * stored values do not match what the scheduler runs is a boot failure rather
 * than a silent mismatch.
 */

import { checksumOf } from './checksum';
import type { ResolvedPolicy, WeightsChoice } from './policy';
import type { ModelIdentity, ModelStamp } from './types';

export const ENGINE_VERSION = '7.0.0';
export const MODEL_VERSION = 'FSRS-7';
export const LIBRARY_PACKAGE = 'ts-fsrs';
export const LIBRARY_VERSION = '6.0.1';
export const LIBRARY_ID = `${LIBRARY_PACKAGE}@${LIBRARY_VERSION}`;

export type WeightsProvenance = {
  readonly source: 'shipped' | 'optimizer';
  readonly id: string;
  readonly checksum: string;
  readonly count: number;
  /** The token written on a record: `s:<checksum>` or `o:<checksum>`. */
  readonly token: string;
};

export function weightsProvenance(choice: WeightsChoice, runtime: readonly number[]): WeightsProvenance {
  if (!Array.isArray(runtime) || runtime.length === 0) {
    throw new Error('The scheduler exposed no FSRS weights.');
  }
  if (!runtime.every((value) => Number.isFinite(value))) {
    throw new Error('The scheduler exposed a non-finite FSRS weight.');
  }

  const checksum = checksumOf(runtime);
  if (choice.kind === 'custom') {
    const expected = checksumOf(choice.values);
    if (expected !== checksum) {
      throw new Error(`The scheduler is running weights ${checksum} but policy expects ${expected}.`);
    }
    return Object.freeze({
      source: 'optimizer' as const,
      id: `fsrs7-optimizer-${checksum.slice(0, 4)}`,
      checksum,
      count: runtime.length,
      token: `o:${checksum}`,
    });
  }

  return Object.freeze({
    source: 'shipped' as const,
    id: 'fsrs7-shipped',
    checksum,
    count: runtime.length,
    token: `s:${checksum}`,
  });
}

export function createIdentity(policy: ResolvedPolicy, provenance: WeightsProvenance): ModelIdentity {
  return Object.freeze({
    engine: ENGINE_VERSION,
    model: MODEL_VERSION,
    library: LIBRARY_ID,
    weights: provenance.token,
    policy: policy.id,
  });
}

/** The token's version prefix. A later model can add a field as `v2`. */
export const MODEL_TOKEN_VERSION = 'v1';

const TOKEN_SEPARATOR = '|';

/**
 * The compact, lossless stamp token, or null when this stamp cannot be written
 * as one.
 *
 * Lossless is the rule: every field must survive a round trip byte for byte, so
 * an empty field or one that contains the separator returns null and the caller
 * stores the full object instead. Nothing is escaped, truncated or guessed.
 */
export function modelToken(identity: ModelIdentity): string | null {
  const fields = [identity.engine, identity.model, identity.library, identity.weights, identity.policy];
  for (const field of fields) {
    if (typeof field !== 'string' || field.trim() === '' || field.includes(TOKEN_SEPARATOR)) return null;
  }
  return [MODEL_TOKEN_VERSION, ...fields].join(TOKEN_SEPARATOR);
}

/** The stamp as it is stored: the token when it is lossless, else the object. */
export function stampOf(identity: ModelIdentity): ModelStamp {
  return modelToken(identity) ?? identity;
}

/** Read either stored form back as the full stamp, or null when it is unreadable. */
export function identityFromStamp(stamp: ModelStamp | null | undefined): ModelIdentity | null {
  if (stamp == null) return null;
  if (typeof stamp === 'object') {
    return typeof stamp.engine === 'string' &&
      typeof stamp.model === 'string' &&
      typeof stamp.library === 'string' &&
      typeof stamp.weights === 'string' &&
      typeof stamp.policy === 'string'
      ? stamp
      : null;
  }
  const parts = stamp.split(TOKEN_SEPARATOR);
  if (parts.length !== 6 || parts[0] !== MODEL_TOKEN_VERSION) return null;
  const [, engine, model, library, weights, policy] = parts;
  if (!engine || !model || !library || !weights || !policy) return null;
  return { engine, model, library, weights, policy };
}

/** The model name a stamp names, for the FSRS-7 checks. */
export function stampModelName(stamp: ModelStamp | null | undefined): string | null {
  return identityFromStamp(stamp)?.model ?? null;
}

export function sameIdentity(a: ModelIdentity, b: ModelIdentity): boolean {
  return (
    a.engine === b.engine &&
    a.model === b.model &&
    a.library === b.library &&
    a.weights === b.weights &&
    a.policy === b.policy
  );
}

export function describeIdentity(identity: ModelIdentity): string {
  return `${identity.model} · engine ${identity.engine} · ${identity.library} · weights ${identity.weights} · policy ${identity.policy}`;
}
