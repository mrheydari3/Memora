/**
 * Content delivery — fetch one static vocabulary resource and prove it.
 *
 * The build writes content-addressed files and a manifest
 * (`scripts/ace-content.mjs`). This module is the only reader: it fetches the
 * manifest, then a resource, and refuses a body whose SHA-256 is not the one the
 * manifest names. A mismatch is retried once and then reported as a failure;
 * nothing is rendered from a body that did not verify.
 *
 * The rules the caller can rely on:
 *   - one request per path. A path already loaded is served from memory; a path
 *     already loading returns the same promise, so two readers never race.
 *   - no polling and no timers left running: every request has an AbortController
 *     that fires once, and its timer is cleared in `finally`.
 *   - every failure is a value, never an exception: `{ status: 'failed', reason }`
 *     with a reason from a closed set.
 *   - the state of a path is visible: `stateOf(path)` is one of
 *     `not-requested`, `loading`, `ready`, `failed`.
 *
 * Phase 2 never calls this on a screen: the bundle still holds every entry, and
 * this loader is the path Phase 3 flips on when the bundle stops carrying
 * content. `resolveCardsWithDelivery` in `./vocabulary.ts` is the seam.
 */

export type DeliveredSpan = { pos: string; start: number; end: number };

export type DeliveredCard = {
  id: string;
  level: string;
  en: string;
  fa: string;
  /** The sentences the card shows, primary first; two for every shipped card. */
  examples: string[];
  /** `spans[i]` belongs to `examples[i]`; null when the pack stores none. */
  spans: (DeliveredSpan | null)[];
};

export type ContentResource = {
  path: string;
  from: number;
  to: number;
  cards: number;
  bytes: number;
  sha256: string;
};

export type ContentLevel = {
  code: string;
  cards: number;
  resources: ContentResource[];
  pack: ContentResource;
};

export type ContentManifest = {
  schema: 2;
  cardSize: number;
  pack: string;
  levels: ContentLevel[];
};

export type DeliveryState = 'not-requested' | 'loading' | 'ready' | 'failed';

export type DeliveryFailure =
  | 'network'
  | 'http'
  | 'timeout'
  | 'integrity'
  | 'shape'
  | 'unsupported';

export type ManifestResult =
  | { status: 'ready'; manifest: ContentManifest }
  | { status: 'failed'; reason: DeliveryFailure };

export type ResourceResult =
  | { status: 'ready'; path: string; cards: DeliveredCard[] }
  | { status: 'failed'; path: string; reason: DeliveryFailure };

export type CardsResult = {
  status: 'ready' | 'partial' | 'failed';
  cards: Map<string, DeliveredCard>;
  /** Ids no resource in the manifest can answer. */
  unresolved: string[];
};

export const MANIFEST_URL = '/content/v2/manifest.json';
const HEX64 = /^[a-f0-9]{64}$/;
const CARD_ID = /^en-(a1|a2|b1|b2|c1)-(\d{4})$/;
const DEFAULT_TIMEOUT_MS = 8_000;

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;
type Loaded = { status: 'ready'; text: string } | { status: 'failed'; reason: DeliveryFailure };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isInt(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min;
}

function readResource(value: unknown): ContentResource | null {
  if (!isRecord(value)) return null;
  if (typeof value.path !== 'string' || !value.path.startsWith('/content/v2/')) return null;
  if (!isInt(value.from, 1) || !isInt(value.to, 1) || value.to < value.from) return null;
  if (!isInt(value.cards, 1) || !isInt(value.bytes, 1)) return null;
  if (typeof value.sha256 !== 'string' || !HEX64.test(value.sha256)) return null;
  return {
    path: value.path,
    from: value.from,
    to: value.to,
    cards: value.cards,
    bytes: value.bytes,
    sha256: value.sha256,
  };
}

/** A manifest this build can use, or null. Never throws. */
export function parseContentManifest(value: unknown): ContentManifest | null {
  if (!isRecord(value)) return null;
  if (value.schema !== 2) return null;
  if (!isInt(value.cardSize, 1)) return null;
  if (typeof value.pack !== 'string' || !HEX64.test(value.pack)) return null;
  if (!Array.isArray(value.levels) || value.levels.length === 0) return null;
  const levels: ContentLevel[] = [];
  for (const entry of value.levels) {
    if (!isRecord(entry)) return null;
    if (typeof entry.code !== 'string' || !/^[a-z][0-9]$/.test(entry.code)) return null;
    if (!isInt(entry.cards, 1)) return null;
    if (!Array.isArray(entry.resources) || entry.resources.length === 0) return null;
    const resources: ContentResource[] = [];
    for (const resource of entry.resources) {
      const parsed = readResource(resource);
      if (!parsed) return null;
      resources.push(parsed);
    }
    const pack = readResource(entry.pack);
    if (!pack) return null;
    levels.push({ code: entry.code, cards: entry.cards, resources, pack });
  }
  return { schema: 2, cardSize: value.cardSize, pack: value.pack, levels };
}

/** The cards of one resource body, or null when the body is not a resource. */
export function parseResource(
  value: unknown,
  expected: { path: string; level: string; from: number; to: number }
): DeliveredCard[] | null {
  if (!isRecord(value)) return null;
  if (value.schema !== 2) return null;
  if (value.level !== expected.level) return null;
  if (value.from !== expected.from || value.to !== expected.to) return null;
  if (!Array.isArray(value.cards)) return null;
  const cards: DeliveredCard[] = [];
  for (const entry of value.cards) {
    if (!isRecord(entry)) return null;
    if (typeof entry.id !== 'string' || !CARD_ID.test(entry.id)) return null;
    if (entry.level !== expected.level) return null;
    if (typeof entry.en !== 'string' || typeof entry.fa !== 'string') return null;
    if (!Array.isArray(entry.examples) || entry.examples.length === 0) return null;
    if (!entry.examples.every((line) => typeof line === 'string' && line.length > 0)) return null;
    const spans = Array.isArray(entry.spans) ? entry.spans : [];
    cards.push({
      id: entry.id,
      level: entry.level,
      en: entry.en,
      fa: entry.fa,
      examples: entry.examples as string[],
      spans: spans.map((span) =>
        isRecord(span) && typeof span.pos === 'string' && isInt(span.start, 0) && isInt(span.end, 0)
          ? { pos: span.pos, start: span.start, end: span.end }
          : null
      ),
    });
  }
  return cards.length === expected.to - expected.from + 1 ? cards : null;
}

/** SHA-256 of the body as UTF-8 hex, or null when the platform has no SubtleCrypto. */
export async function sha256Hex(text: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export type DeliveryOptions = {
  /** Prefixed to every path; empty for the app's own origin. */
  baseUrl?: string;
  fetch?: Fetcher;
  timeoutMs?: number;
};

export type ContentDelivery = ReturnType<typeof createContentDelivery>;

export function createContentDelivery(options: DeliveryOptions = {}) {
  const baseUrl = options.baseUrl ?? '';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetcher: Fetcher =
    options.fetch ?? ((input, init) => globalThis.fetch(input, init));

  const states = new Map<string, DeliveryState>();
  const pending = new Map<string, Promise<unknown>>();
  let manifestResult: ManifestResult | null = null;
  const resources = new Map<string, ResourceResult>();

  async function readOnce(path: string): Promise<Loaded> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const response = await fetcher(`${baseUrl}${path}`, { signal: controller.signal });
      if (!response.ok) return { status: 'failed', reason: 'http' };
      const text = await response.text();
      return { status: 'ready', text };
    } catch {
      return { status: 'failed', reason: timedOut ? 'timeout' : 'network' };
    } finally {
      clearTimeout(timer);
    }
  }

  /** One attempt plus one retry, with the digest checked on each body. */
  async function readVerified(path: string, expectedSha256: string): Promise<Loaded> {
    let last: Loaded = { status: 'failed', reason: 'network' };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const loaded = await readOnce(path);
      if (loaded.status === 'failed') {
        last = loaded;
        continue;
      }
      const actual = await sha256Hex(loaded.text);
      if (actual === null) return { status: 'failed', reason: 'unsupported' };
      if (actual === expectedSha256.toLowerCase()) return loaded;
      last = { status: 'failed', reason: 'integrity' };
    }
    return last;
  }

  function once<T>(key: string, run: () => Promise<T>): Promise<T> {
    const existing = pending.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    states.set(key, 'loading');
    const promise = run()
      .then((result) => {
        states.set(key, (result as { status?: string }).status === 'ready' ? 'ready' : 'failed');
        return result;
      })
      .catch(() => {
        states.set(key, 'failed');
        return { status: 'failed', path: key, reason: 'network' } as unknown as T;
      })
      .finally(() => {
        pending.delete(key);
      });
    pending.set(key, promise as Promise<unknown>);
    return promise;
  }

  async function loadManifest(): Promise<ManifestResult> {
    if (manifestResult) return manifestResult;
    const result = await once<ManifestResult>(MANIFEST_URL, async () => {
      const loaded = await readOnce(MANIFEST_URL);
      if (loaded.status === 'failed') return { status: 'failed', reason: loaded.reason };
      let parsed: unknown;
      try {
        parsed = JSON.parse(loaded.text);
      } catch {
        return { status: 'failed', reason: 'shape' };
      }
      const manifest = parseContentManifest(parsed);
      if (!manifest) return { status: 'failed', reason: 'shape' };
      return { status: 'ready', manifest };
    });
    manifestResult = result;
    return result;
  }

  function descriptorFor(path: string): ContentResource | null {
    if (!manifestResult || manifestResult.status !== 'ready') return null;
    for (const level of manifestResult.manifest.levels) {
      if (level.pack.path === path) return level.pack;
      for (const resource of level.resources) {
        if (resource.path === path) return resource;
      }
    }
    return null;
  }

  function levelOf(path: string): string | null {
    const match = /^\/content\/v2\/([a-z][0-9])\//.exec(path);
    return match ? match[1] : null;
  }

  async function loadResource(path: string): Promise<ResourceResult> {
    const cached = resources.get(path);
    if (cached) return cached;
    const manifest = await loadManifest();
    if (manifest.status === 'failed') {
      return { status: 'failed', path, reason: manifest.reason };
    }
    const descriptor = descriptorFor(path);
    const level = levelOf(path);
    if (!descriptor || !level) return { status: 'failed', path, reason: 'shape' };

    const result = await once<ResourceResult>(path, async () => {
      const loaded = await readVerified(path, descriptor.sha256);
      if (loaded.status === 'failed') {
        return { status: 'failed', path, reason: loaded.reason };
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(loaded.text);
      } catch {
        return { status: 'failed', path, reason: 'shape' };
      }
      const cards = parseResource(parsed, {
        path,
        level,
        from: descriptor.from,
        to: descriptor.to,
      });
      if (!cards) return { status: 'failed', path, reason: 'shape' };
      return { status: 'ready', path, cards };
    });
    resources.set(path, result);
    return result;
  }

  /** The resource that holds this id, or null when the manifest cannot say. */
  function resourceFor(manifest: ContentManifest, id: string): ContentResource | null {
    const match = CARD_ID.exec(id);
    if (!match) return null;
    const level = manifest.levels.find((entry) => entry.code === match[1]);
    if (!level) return null;
    const number = Number(match[2]);
    return level.resources.find((resource) => resource.from <= number && number <= resource.to) ?? null;
  }

  async function loadCards(ids: readonly string[]): Promise<CardsResult> {
    const manifest = await loadManifest();
    if (manifest.status === 'failed') {
      return { status: 'failed', cards: new Map(), unresolved: [...ids] };
    }
    const wanted = new Set<string>();
    const unresolved: string[] = [];
    for (const id of ids) {
      const resource = resourceFor(manifest.manifest, id);
      if (resource) wanted.add(resource.path);
      else unresolved.push(id);
    }

    const loaded = await Promise.all([...wanted].map((path) => loadResource(path)));
    const cards = new Map<string, DeliveredCard>();
    let failures = 0;
    for (const result of loaded) {
      if (result.status === 'failed') {
        failures += 1;
        continue;
      }
      for (const card of result.cards) cards.set(card.id, card);
    }
    const missing = ids.filter((id) => !cards.has(id) && !unresolved.includes(id));
    const status = failures === 0 ? 'ready' : cards.size > 0 ? 'partial' : 'failed';
    return { status, cards, unresolved: [...unresolved, ...missing] };
  }

  /** A loaded card by id, or undefined. Never starts a request. */
  function card(id: string): DeliveredCard | undefined {
    for (const result of resources.values()) {
      if (result.status !== 'ready') continue;
      const found = result.cards.find((entry) => entry.id === id);
      if (found) return found;
    }
    return undefined;
  }

  function stateOf(path: string): DeliveryState {
    return states.get(path) ?? 'not-requested';
  }

  /** Test hook: forget every state, result and in-flight promise. */
  function reset(): void {
    states.clear();
    pending.clear();
    resources.clear();
    manifestResult = null;
  }

  return {
    loadManifest,
    loadResource,
    loadCards,
    stateOf,
    card,
    reset,
  };
}

/** The app's delivery instance. One manifest, one request per resource. */
export const contentDelivery = createContentDelivery();
