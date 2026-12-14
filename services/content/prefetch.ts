/**
 * Prefetch — fill the store from the CDN before the learner needs it.
 *
 * Phase 4 seeds the store from the bundle when a session starts. This module is
 * the other half: it asks the manifest which 24-card resources cover the cards
 * the ranking wants, fetches those resources, and writes what verified through
 * the same bounded store and the same transaction — one writer, one policy.
 *
 * The rules:
 *
 *   - **It proposes, the store decides.** `repository.put` is the only way cards
 *     enter. The installed policy is the same predictive one Phase 4 installs;
 *     this module never sets a policy and never writes a record itself.
 *   - **It only fetches for cards it does not hold.** The store is read once
 *     (`list()`); a ranked card already on the device is not fetched again. When
 *     every ranked card is already held, the run costs one read and no request.
 *   - **The budget is fixed.** At most `PREFETCH_RESOURCES` resources, at most
 *     `PREFETCH_BYTES` of declared bytes, and nothing at all unless at least
 *     `PREFETCH_MIN_FREE_BYTES` of browser quota is free. A resource that would
 *     break the byte budget is skipped, never partially fetched.
 *   - **One run, one attempt.** There is no timer here, no loop and no retry
 *     beyond the loader's own single retry per body. A failed run returns a
 *     value and is not tried again until the next page load.
 *   - **Nothing is written unless the whole batch is ready.** A resource that
 *     fails stops the run before the single `put`, so a partial batch never
 *     replaces a store the learner already has.
 *
 * Nothing in this module reads or writes learning state: it takes the state as
 * an argument for the ranking and gives it back untouched.
 */

import { DEFAULT_OFFLINE_TARGET, offlinePriority, type SelectionState } from '../memory/policy/offline';
import {
  type ContentDelivery,
  type ContentManifest,
  type ContentResource,
  type DeliveredCard,
  type DeliveryFailure,
  type ManifestResult,
} from './delivery';
import type { ContentRepository } from './repository';
import { PRESSURE_FREE_BYTES } from './budget';

/** Five 24-card resources cover the 100-card target with room to spare. */
/**
 * How many resources a run may fetch (WP-11).
 *
 * Five 24-card resources cover 100 contiguous cards, which is what the old
 * ranking produced. The one order can leave a gap: introduced words that are not
 * due sort behind new ones, so the 100 ranked ids can span six or seven
 * resources. The count is therefore derived from the target with room for two
 * gaps; the byte budget is still the real limit.
 */
export const PREFETCH_RESOURCES = 7;
/** Declared bytes of resources in one run: five resources are ~31 KB raw. */
export const PREFETCH_BYTES = 64 * 1024;
/**
 * Do not start with less free room than this, so a prefetch never pushes the
 * device into pressure. The number is the budget manager's, not a second copy:
 * the prefetcher refuses to *add* below the line the manager *subtracts* below.
 */
export const PREFETCH_MIN_FREE_BYTES = PRESSURE_FREE_BYTES;

export type PrefetchSkip =
  | 'nothing-wanted'
  | 'already-held'
  | 'quota'
  | 'cancelled';

export type PrefetchResult =
  | {
      status: 'ready';
      /** Resources fetched and verified. */
      resources: number;
      /** Cards written in one transaction. */
      cards: number;
      /** Declared bytes of the resources fetched. */
      bytes: number;
      /** Ranked cards the run did not find on the device. */
      wanted: number;
    }
  | { status: 'skipped'; reason: PrefetchSkip }
  | { status: 'failed'; reason: DeliveryFailure | 'rank' | 'store' };

export type PrefetchDeps = {
  delivery: ContentDelivery;
  repository: ContentRepository;
  /** The ranking, injectable so a test can make it throw. */
  rank?: typeof offlinePriority;
  now?: () => number;
  /** Free browser quota in bytes, or null when the platform cannot say. */
  freeBytes?: () => Promise<number | null>;
  /** False when the run must stop starting new requests (tab closed, hidden). */
  shouldContinue?: () => boolean;
};

const CARD_ID = /-([a-z][0-9])-(\d+)$/;

/** The resource that holds this id, by the manifest's own ranges. */
export function resourceFor(manifest: ContentManifest, id: string): ContentResource | null {
  const match = CARD_ID.exec(id);
  if (!match) return null;
  const level = manifest.levels.find((entry) => entry.code === match[1]);
  if (!level) return null;
  const number = Number(match[2]);
  return level.resources.find((resource) => resource.from <= number && number <= resource.to) ?? null;
}

export type ResourcePlan = {
  resources: ContentResource[];
  bytes: number;
};

/**
 * The resources to fetch, in rank order, inside both budgets.
 *
 * Rank order matters: the first resources requested are the ones that hold the
 * cards closest to the top of the ranking, so a run cut short by the budget or
 * by a closed tab has fetched the most useful part first.
 */
export function planResources(
  manifest: ContentManifest,
  ids: readonly string[],
  budget: { resources?: number; bytes?: number } = {}
): ResourcePlan {
  const maxResources = budget.resources ?? PREFETCH_RESOURCES;
  const maxBytes = budget.bytes ?? PREFETCH_BYTES;
  const seen = new Set<string>();
  const resources: ContentResource[] = [];
  let bytes = 0;
  for (const id of ids) {
    if (resources.length >= maxResources) break;
    const resource = resourceFor(manifest, id);
    if (!resource || seen.has(resource.path)) continue;
    if (bytes + resource.bytes > maxBytes) continue;
    seen.add(resource.path);
    resources.push(resource);
    bytes += resource.bytes;
  }
  return { resources, bytes };
}

/**
 * One prefetch run. Never throws: every failure is a value.
 *
 * The order of the checks is the order of the cost: rank (no I/O), read the
 * store (one transaction), read the manifest (one request, cached after the
 * first), check quota, then fetch. A run that cannot help stops before it spends
 * a request.
 */
export async function prefetchOfflineCards(
  state: SelectionState,
  deps: PrefetchDeps
): Promise<PrefetchResult> {
  const rank = deps.rank ?? offlinePriority;
  const now = deps.now ?? (() => Date.now());

  let selection;
  try {
    selection = rank({ state, now: now(), target: DEFAULT_OFFLINE_TARGET });
  } catch {
    return { status: 'failed', reason: 'rank' };
  }
  if (selection.ids.length === 0) return { status: 'skipped', reason: 'nothing-wanted' };

  let held: Set<string>;
  try {
    held = new Set((await deps.repository.list()).map((entry) => entry.id));
  } catch {
    return { status: 'failed', reason: 'store' };
  }
  const wanted = selection.ids.filter((id) => !held.has(id));
  if (wanted.length === 0) return { status: 'skipped', reason: 'already-held' };

  const manifest: ManifestResult = await deps.delivery.loadManifest();
  if (manifest.status === 'failed') return { status: 'failed', reason: manifest.reason };

  const plan = planResources(manifest.manifest, wanted);
  if (plan.resources.length === 0) return { status: 'skipped', reason: 'nothing-wanted' };

  if (deps.freeBytes) {
    let free: number | null = null;
    try {
      free = await deps.freeBytes();
    } catch {
      free = null;
    }
    if (free !== null && free < PREFETCH_MIN_FREE_BYTES) {
      return { status: 'skipped', reason: 'quota' };
    }
  }

  const cards: DeliveredCard[] = [];
  for (const resource of plan.resources) {
    if (deps.shouldContinue && !deps.shouldContinue()) {
      return { status: 'skipped', reason: 'cancelled' };
    }
    const result = await deps.delivery.loadResource(resource.path);
    if (result.status !== 'ready') return { status: 'failed', reason: result.reason };
    // Only cards the ranking still wants: a resource may run past the target, and
    // writing those would evict a wanted card for an unwanted one.
    for (const card of result.cards) if (selection.keep.has(card.id)) cards.push(card);
  }
  if (cards.length === 0) return { status: 'skipped', reason: 'nothing-wanted' };

  const write = await deps.repository.put(cards);
  if (!write.ok) return { status: 'failed', reason: 'store' };

  return {
    status: 'ready',
    resources: plan.resources.length,
    cards: cards.length,
    bytes: plan.bytes,
    wanted: wanted.length,
  };
}
