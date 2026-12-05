/**
 * Presentation helpers.
 *
 * Pure functions only: every date helper takes an explicit `now` so screens
 * and scenario fixtures can render a stable, testable "today".
 */

const DAY_MS = 86_400_000;

/** Thousands-separated integer, e.g. 6080 → "6,080". */
export function count(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

/** Ratio to a percentage string, e.g. 0.78 → "78%". Non-finite input is "—". */
export function percent(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(digits)}%`;
}

/** Compact duration: "45s", "12m", "1h 20m". */
export function durationLabel(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours}h ${rest}m` : `${hours}h`;
}

/** "1 word" / "8 words". */
export function plural(value: number, singular: string, pluralForm?: string): string {
  if (value === 1) return singular;
  return pluralForm ?? `${singular}s`;
}

/** Time-of-day greeting. */
export function greeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 5) return 'Still up?';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function startOfDay(value: Date | number | string = new Date()): Date {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function addDays(value: Date | number | string, days: number): Date {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date;
}

/** Local calendar day key, `YYYY-MM-DD`. Never UTC — "today" is the learner's today. */
export function localDateKey(value: Date | number | string = new Date()): string {
  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Relative day wording for a due date: "today", "tomorrow", "Friday", "12 Mar". */
export function dayLabel(value: Date | number | string, now: Date = new Date()): string {
  const target = startOfDay(value).getTime();
  const today = startOfDay(now).getTime();
  const diff = Math.round((target - today) / DAY_MS);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  const date = new Date(value);
  if (Math.abs(diff) < 7) return date.toLocaleDateString('en-US', { weekday: 'long' });
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}

/** Collision-resistant id for reviews, mistakes and sessions. */
export function eventId(prefix: string, now: Date = new Date()): string {
  return `${prefix}-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
