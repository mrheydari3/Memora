/**
 * The restore receipt (A3).
 *
 * Settings used to set "Backup restored" in React state and reload in the same
 * tick, so the reload destroyed the only proof the learner had that anything
 * happened. The receipt now travels in the URL of the reloaded page: no storage
 * key, no new format, nothing written to the library. `?restored=backup` is the
 * marker the audit asks for, and the three facts ride beside it so the page can
 * print them after the reload without re-reading the file.
 */

export type RestoreSource = 'backup' | 'snapshot';

export type RestoreReceipt = {
  source: RestoreSource;
  words: number;
  reviews: number;
  /** The backup's own `exportedAt`, when the file carried one. */
  at: string | null;
};

const SOURCES: RestoreSource[] = ['backup', 'snapshot'];

const readCount = (value: string | null): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const readDate = (value: string | null): string | null => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

/**
 * The receipt a reloaded page should show, or null when there is none.
 *
 * An unknown marker is ignored rather than shown as an empty card: the URL is
 * user-editable, and a typo must not put a receipt on a Settings page where
 * nothing was restored.
 */
export function readRestoreReceipt(search: string): RestoreReceipt | null {
  const query = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const marker = query.get('restored');
  if (!marker || !SOURCES.includes(marker as RestoreSource)) return null;
  return {
    source: marker as RestoreSource,
    words: readCount(query.get('words')),
    reviews: readCount(query.get('reviews')),
    at: readDate(query.get('at')),
  };
}

/** The query string the restored page is opened with. */
export function restoreReceiptQuery(receipt: RestoreReceipt): string {
  const query = new URLSearchParams({ restored: receipt.source });
  query.set('words', String(receipt.words));
  query.set('reviews', String((receipt.reviews ?? [])));
  if (receipt.at) query.set('at', receipt.at);
  return query.toString();
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "2 Dec 2026, 18:40" — the backup's date, in the receipt's own words. */
export function formatReceiptDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const day = date.getDate();
  const month = MONTHS[date.getMonth()];
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${date.getFullYear()}, ${hours}:${minutes}`;
}

/**
 * The backup file's own `exportedAt`, or null when it has none (a v3 export).
 *
 * Read from the raw text before the restore replaces anything, so the receipt
 * states the date the backup was made rather than the date it was applied.
 */
export function readBackupExportedAt(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as { exportedAt?: unknown };
    return typeof parsed.exportedAt === 'string' ? readDate(parsed.exportedAt) : null;
  } catch {
    return null;
  }
}

/** The receipt's one sentence: what was restored, and from when. */
export function receiptLines(receipt: RestoreReceipt): { counts: string; date: string | null } {
  const words = `${receipt.words.toLocaleString('en-US')} ${receipt.words === 1 ? 'word' : 'words'}`;
  const reviews = `${(receipt.reviews ?? []).toLocaleString('en-US')} ${
    receipt.reviews === 1 ? 'review' : 'reviews'
  }`;
  const when = formatReceiptDate(receipt.at);
  return {
    counts: `${words} · ${reviews}`,
    date: when
      ? `Backup made ${when}.`
      : receipt.source === 'snapshot'
        ? 'This device’s own snapshot.'
        : null,
  };
}
