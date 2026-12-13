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
import type { ModelIdentity } from './types';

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
