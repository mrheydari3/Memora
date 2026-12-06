import type { Settings } from './types';
import { readSettings } from '../services/storage/schema';

export type SettingsReadResult =
  | { status: 'missing' }
  | { status: 'valid'; settings: Settings }
  | { status: 'corrupt'; raw: string };

/**
 * Pure parser so missing and malformed settings cannot be conflated. A value is
 * valid only when the fields the app reads have the right types (D-5.1); an
 * object is not enough.
 */
export function parseSettingsValue(raw: string | null): SettingsReadResult {
  if (raw === null) return { status: 'missing' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { status: 'corrupt', raw };
  }
  const settings = readSettings(parsed);
  return settings === null ? { status: 'corrupt', raw } : { status: 'valid', settings };
}
