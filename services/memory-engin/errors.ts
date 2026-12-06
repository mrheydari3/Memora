/**
 * Typed failures for the Memory Engin 7.0 scheduler seam.
 *
 * Every adapter method returns a result object instead of throwing. A caller
 * that cannot schedule must still be able to keep the card exactly as it was,
 * record no review and tell the user; an exception crossing the seam would make
 * "the scheduler failed" indistinguishable from "the save failed".
 *
 * `EngineFailure` is JSON-safe on purpose: it can be stored in the diagnostics
 * surface or shown in a notice without a stack trace or a library object.
 */

export type EngineErrorCode =
  | 'model-unavailable'
  | 'policy-invalid'
  | 'invalid-record'
  | 'invalid-input'
  | 'not-scheduled'
  | 'scheduler-failed';

export type EngineFailure = {
  readonly code: EngineErrorCode;
  readonly message: string;
  /** True when calling again later can plausibly succeed (init, transient). */
  readonly retryable: boolean;
  /** How many initialisation attempts were spent before this failure. */
  readonly attempts?: number;
  /** A short, serialisable description of the underlying error. */
  readonly cause?: string;
  readonly details?: Readonly<Record<string, string | number | boolean>>;
};

export type EngineResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: EngineFailure };

/** One line of cause text, never a library object or a stack. */
export function describeCause(cause: unknown): string {
  if (cause instanceof Error) return `${cause.name}: ${cause.message}`.slice(0, 400);
  if (typeof cause === 'string') return cause.slice(0, 400);
  try {
    return JSON.stringify(cause).slice(0, 400);
  } catch {
    return 'unserialisable failure';
  }
}

export function engineFailure(
  code: EngineErrorCode,
  message: string,
  options: {
    retryable?: boolean;
    attempts?: number;
    cause?: unknown;
    details?: Record<string, string | number | boolean>;
  } = {},
): EngineFailure {
  const failure: {
    code: EngineErrorCode;
    message: string;
    retryable: boolean;
    attempts?: number;
    cause?: string;
    details?: Readonly<Record<string, string | number | boolean>>;
  } = { code, message, retryable: options.retryable ?? false };
  if (options.attempts !== undefined) failure.attempts = options.attempts;
  if (options.cause !== undefined) failure.cause = describeCause(options.cause);
  if (options.details !== undefined) failure.details = Object.freeze({ ...options.details });
  return Object.freeze(failure);
}
