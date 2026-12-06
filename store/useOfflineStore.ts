import { create } from 'zustand';
import type { OfflinePhase } from '../services/offline-core';

type OfflineStore = {
  phase: OfflinePhase;
  detail: string | null;
  registered: boolean;
  shellEntries: number;
  runtimeEntries: number;
  updateWaiting: boolean;
  setStatus: (status: Partial<Omit<OfflineStore, 'setStatus'>>) => void;
  reset: () => void;
};

const initial = {
  phase: 'idle' as OfflinePhase,
  detail: null,
  registered: false,
  shellEntries: 0,
  runtimeEntries: 0,
  updateWaiting: false,
};

/**
 * One source of truth for the Offline screen and the Settings row. A saved
 * preference is not a working cache: `phase` changes only after inspecting the
 * registration and the worker's own cache.
 */
export const useOfflineStore = create<OfflineStore>((set) => ({
  ...initial,
  setStatus: (status) => set(status),
  reset: () => set(initial),
}));
