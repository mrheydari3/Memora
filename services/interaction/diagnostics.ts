/**
 * Diagnostics — what the engine believes happened, bounded.
 *
 * The lab and the reports both read this, and the ring is deliberately small: 50
 * records is enough to watch a gesture, a tap, an outcome and a navigation in
 * order, and it cannot grow for the life of the session. Nothing here is
 * persisted, nothing is sent anywhere, and no record holds content.
 *
 * The status vocabulary is the point. "Requested", "dispatched", "system-managed",
 * "suppressed", "unsupported", "failed" and "device-verified" are different
 * claims, and only the last one may ever be asserted by a human with a phone.
 * A browser cannot promote anything to `device-verified`.
 */
import type { ChannelDecisions, ChannelStatus, SuppressionReason } from './policy';
import type {
  InteractionIntent,
  InteractionModality,
  InteractionOutcome,
  InteractionPhase,
} from './contract';

export type DispatchStatus =
  | 'requested'
  | 'dispatched'
  | 'system-managed'
  | 'suppressed'
  | 'unsupported'
  | 'failed'
  /** Only ever set from the lab, by a person, after a real device check. */
  | 'device-verified';

export type ChannelReport = {
  status: DispatchStatus;
  reason: SuppressionReason | null;
  /** Who owns the cue: the switch overlay, the semantic engine, or nobody. */
  owner: string | null;
};

export type InteractionRecord = {
  id: string;
  intent: InteractionIntent;
  target: string;
  modality: InteractionModality;
  phase: InteractionPhase;
  outcome: InteractionOutcome | null;
  at: number;
  /** Milliseconds from acceptance to settle, or null while still open. */
  durationMs: number | null;
  duplicate: boolean;
  channels: { haptic: ChannelReport; motion: ChannelReport; colour: ChannelReport };
};

export type InteractionCounters = {
  /** Interactions that reached `accepted` (one command each). */
  accepted: number;
  /** Deliveries deduped instead of dispatched. The duplicate-command counter. */
  duplicates: number;
  hapticsDispatched: number;
  hapticsSystemManaged: number;
  motionsStarted: number;
  motionsSettled: number;
  coloursApplied: number;
  failures: number;
};

export type DiagnosticsSnapshot = {
  records: InteractionRecord[];
  counters: InteractionCounters;
  /** True only if a human confirmed a tick on a real device in this session. */
  deviceVerified: boolean;
};

export type Diagnostics = {
  open: (input: {
    id: string;
    intent: InteractionIntent;
    target: string;
    modality: InteractionModality;
    phase: InteractionPhase;
    outcome: InteractionOutcome | null;
    at: number;
    duplicate: boolean;
    decisions: ChannelDecisions;
  }) => void;
  /** Record what each channel actually did, after the sinks ran. */
  report: (id: string, channels: Partial<Record<'haptic' | 'motion' | 'colour', ChannelReport>>) => void;
  close: (id: string, phase: InteractionPhase, at: number) => void;
  count: (increment: Partial<InteractionCounters>) => void;
  /** Set only from a lab confirmation; there is no automatic promotion. */
  markDeviceVerified: (verified: boolean) => void;
  snapshot: () => DiagnosticsSnapshot;
  subscribe: (listener: () => void) => () => void;
  clear: () => void;
};

export const DIAGNOSTIC_RING_SIZE = 50;

const EMPTY_COUNTERS: InteractionCounters = {
  accepted: 0,
  duplicates: 0,
  hapticsDispatched: 0,
  hapticsSystemManaged: 0,
  motionsStarted: 0,
  motionsSettled: 0,
  coloursApplied: 0,
  failures: 0,
};

/** Map a policy decision to the status the lab shows before a sink runs. */
function statusFor(status: ChannelStatus): DispatchStatus {
  return status === 'allowed' ? 'requested' : status === 'unsupported' ? 'unsupported' : 'suppressed';
}

export function createDiagnostics(limit = DIAGNOSTIC_RING_SIZE): Diagnostics {
  const records: InteractionRecord[] = [];
  let counters: InteractionCounters = { ...EMPTY_COUNTERS };
  const listeners = new Set<() => void>();
  let deviceVerified = false;

  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  const find = (id: string): InteractionRecord | undefined =>
    records.find((record) => record.id === id);

  return {
    open({ id, intent, target, modality, phase, outcome, at, duplicate, decisions }) {
      const record: InteractionRecord = {
        id,
        intent,
        target,
        modality,
        phase,
        outcome,
        at,
        durationMs: null,
        duplicate,
        channels: {
          haptic: { status: statusFor(decisions.haptic.status), reason: decisions.haptic.reason, owner: decisions.haptic.owner },
          motion: { status: statusFor(decisions.motion.status), reason: decisions.motion.reason, owner: decisions.motion.owner },
          colour: { status: statusFor(decisions.colour.status), reason: decisions.colour.reason, owner: decisions.colour.owner },
        },
      };
      records.unshift(record);
      if (records.length > limit) records.length = limit;
      notify();
    },
    report(id, channels) {
      const record = find(id);
      if (!record) return;
      for (const name of ['haptic', 'motion', 'colour'] as const) {
        const report = channels[name];
        if (report) record.channels[name] = report;
      }
      notify();
    },
    close(id, phase, at) {
      const record = find(id);
      if (!record) return;
      record.phase = phase;
      record.durationMs = Math.max(0, at - record.at);
      notify();
    },
    count(increment) {
      // Sums, not replaces: counters are deltas, so a delivery can add its own
      // contribution without having to know the running total.
      const next = { ...counters };
      for (const key of Object.keys(increment) as Array<keyof InteractionCounters>) {
        next[key] += increment[key] ?? 0;
      }
      counters = next;
      notify();
    },
    markDeviceVerified(verified) {
      deviceVerified = verified;
      notify();
    },
    snapshot: () => ({ records: [...records], counters: { ...counters }, deviceVerified }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clear() {
      records.length = 0;
      counters = { ...EMPTY_COUNTERS };
      notify();
    },
  };
}

/**
 * The process-wide diagnostics the app writes into. One instance, so the lab and
 * the production surfaces describe the same session; the ring inside it is what
 * keeps that from being a leak.
 */
export const interactionDiagnostics = createDiagnostics();
