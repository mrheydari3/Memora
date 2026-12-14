/**
 * Phase 9 storage benchmark: what a library costs, at 10k / 50k / 100k entries.
 *
 * This measures the repository's real layout — `saveLearningStateToStorage` plans
 * the chunks, compresses and writes them — against an in-memory store, so the
 * bytes and chunk counts are the ones a browser would write. Timings are Node on
 * the machine named in the output; they say "this code, this machine", not "an
 * iPhone".
 *
 * Run: node --import ./scripts/ts-resolve.mjs scripts/bench-storage.ts
 */

import os from 'node:os';
import { bootEngine } from '../services/memory/model/bootstrap';
import { activateStoredEngineAllOrNothing } from '../services/storage/engineActivation';
import {
  hydrateLearningState,
  saveLearningStateToStorage,
  type LearningStorage,
} from '../services/storage/persistence';
import { V4_ROOT_KEY } from '../services/storage/migrate';
import { buildFixture } from '../tests/memory-engin/fixtures';
import type { AppState } from '../services/engines/types';
import type { EngineRecord } from '../services/memory/model/types';

const NOW = new Date('2026-12-06T12:00:00.000Z');

class MemoryStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }
  async getAllKeys(): Promise<string[]> {
    return [...this.map.keys()];
  }
  bytes(): number {
    let total = 0;
    for (const [key, value] of this.map) total += key.length + value.length;
    return total;
  }
}

const SIZES = [10_000, 50_000, 100_000];

/** F4's real shapes, extended to N words and N/3 reviews. */
async function storeAt(words: number): Promise<{ storage: MemoryStorage; state: AppState }> {
  const spec = await buildFixture('F4', NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  const state = await hydrateLearningState(
    JSON.parse(spec.entries[V4_ROOT_KEY]) as never,
    storage
  );

  const template = state.memory['en-a1-0001'] as EngineRecord;
  const memory: Record<string, EngineRecord> = {};
  for (let index = 0; index < words; index += 1) {
    const id = index < 6_080 ? Object.keys(state.memory)[index] : `bench-${index}`;
    const record = state.memory[id] ?? template;
    memory[id] = { ...record };
  }
  const next: AppState = { ...state, memory };

  const fresh = new MemoryStorage();
  const saved = await saveLearningStateToStorage(next, fresh);
  if (!saved.ok) throw new Error(`could not seed ${words} words: ${JSON.stringify(saved)}`);
  return { storage: fresh, state: next };
}

function mb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(2);
}

async function main(): Promise<void> {
  const boot = await bootEngine();
  if (!boot.ok) throw new Error('engine did not boot');
  console.log(
    `# Phase 9 storage benchmark\n` +
      `node ${process.version} · ${os.platform()} ${os.release()} · ${os.arch()} · ` +
      `${os.cpus()[0]?.model ?? 'unknown CPU'} · ${Math.round(os.totalmem() / 1024 / 1024)} MB RAM\n`
  );
  console.log('| entries | store bytes | root bytes | chunk sets | save ms | hydrate ms | needs room | plan ms |');
  console.log('| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');

  for (const size of SIZES) {
    const { storage } = await storeAt(size);
    const root = JSON.parse((await storage.getItem(V4_ROOT_KEY))!) as {
      progress?: { memory?: { chunks?: number; keys?: string[] }; records?: Record<string, unknown> };
    };
    const memoryChunks = root.progress?.memory?.keys?.length ?? root.progress?.memory?.chunks ?? 0;
    const chunkSets = 1 + Object.keys(root.progress?.records ?? {}).length;

    // A save of the whole library at this size, measured from a cold store.
    const timing = new MemoryStorage();
    const savedAt = Date.now();
    const state = await hydrateLearningState(
      JSON.parse((await storage.getItem(V4_ROOT_KEY))!) as never,
      storage
    );
    const save = await saveLearningStateToStorage(state, timing);
    const saveMs = Date.now() - savedAt;
    if (!save.ok) throw new Error(`save failed at ${size}`);

    const hydrateAt = Date.now();
    await hydrateLearningState(JSON.parse((await timing.getItem(V4_ROOT_KEY))!) as never, timing);
    const hydrateMs = Date.now() - hydrateAt;

    // What a global activation would need, from the planner's own refusal:
    // nothing is written when the budget is zero.
    const planAt = Date.now();
    const refusal = await activateStoredEngineAllOrNothing({
      storage: timing,
      engine: boot.engine,
      now: NOW,
      budgetBytes: 0,
    });
    const planMs = Date.now() - planAt;
    if (refusal.status !== 'refused') {
      throw new Error(`expected a refusal at ${size}, got ${refusal.status}`);
    }

    console.log(
      `| ${size.toLocaleString('en-US')} | ${mb(timing.bytes())} MB | ` +
        `${mb((await timing.getItem(V4_ROOT_KEY))!.length)} MB | ${memoryChunks} memory / ${chunkSets} sets | ` +
        `${saveMs} | ${hydrateMs} | ${mb(refusal.requiredBytes)} MB | ${planMs} |`
    );
  }
}

void main();
