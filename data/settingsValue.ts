import type { Settings } from './types';

export type SettingsReadResult =
  | { status: 'missing' }
  | { status: 'valid'; settings: Settings }
  | { status: 'corrupt'; raw: string };

/** Pure parser so missing and malformed settings cannot be conflated. */
export function parseSettingsValue(raw: string | null): SettingsReadResult {
  if (raw === null) return { status: 'missing' };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 'corrupt', raw };
    }
    return { status: 'valid', settings: parsed as Settings };
  } catch {
    return { status: 'corrupt', raw };
  }
}
