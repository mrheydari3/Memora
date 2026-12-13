/**
 * How a date is said in the interface.
 *
 * One formatter, so a preview button, a word page and a report cannot describe
 * the same interval three ways. These are labels, not scheduling: nothing here
 * reads a clock that the caller did not give it.
 */

import type { Rating } from '../engines/types';

export type Preview = { rating: Rating; label: string; due: string };

function formatInterval(seconds: number): string {
  const minutes = seconds / 60;
  const hours = minutes / 60;
  const days = hours / 24;
  const months = days / 30;
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}m`;
  if (hours < 24) return `${Math.round(hours)}h`;
  if (days < 30) return `${Math.round(days)}d`;
  return `${months.toFixed(1)}mo`;
}

/** "Due in" label measured from `now`. */
export function formatDueIn(due: string, now: Date = new Date()): string {
  const diff = (new Date(due).getTime() - now.getTime()) / 1000;
  if (!Number.isFinite(diff)) return '—';
  if (diff <= 60) return '<1m';
  return formatInterval(diff);
}

/** Whole days between `now` and a due date, rounded down; null if unreadable. */
export function daysUntil(due: string, now: Date = new Date()): number | null {
  const target = new Date(due).getTime();
  if (!Number.isFinite(target)) return null;
  return Math.floor((target - now.getTime()) / 86_400_000);
}
