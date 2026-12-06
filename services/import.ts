/**
 * Read a user-selected JSON file for restore (D-5.2).
 *
 * The file is refused by size before a single byte is read, so a hostile or
 * accidental 300 MB file cannot reach `JSON.parse` and stall or kill the tab.
 * The app is web/PWA-only, so the browser file input is the complete
 * implementation; other platforms report a cancellation instead of pretending a
 * restore happened.
 */

import { MAX_BACKUP_BYTES } from './storage/schema';

export type PickResult =
  | { status: 'picked'; text: string }
  | { status: 'cancelled' }
  | { status: 'too-large'; bytes: number; limit: number };

/** The part of a browser File this module needs, so it can be tested. */
export type PickedFile = {
  size: number;
  text: () => Promise<string>;
};

/**
 * Size check first, read second. A file above the cap is never read, and a read
 * that fails is a cancellation, not a half-parsed payload.
 */
export async function readPickedFile(file: PickedFile): Promise<PickResult> {
  if (file.size > MAX_BACKUP_BYTES) {
    return { status: 'too-large', bytes: file.size, limit: MAX_BACKUP_BYTES };
  }
  try {
    return { status: 'picked', text: await file.text() };
  } catch {
    return { status: 'cancelled' };
  }
}

export function pickJsonFile(): Promise<PickResult> {
  // The document is the complete platform check: this app ships as a web/PWA,
  // and keeping react-native out of this module lets the size guard be tested
  // in Node without pulling the whole renderer in.
  if (typeof document === 'undefined') {
    return Promise.resolve({ status: 'cancelled' });
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    let settled = false;

    const finish = (value: PickResult) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        finish({ status: 'cancelled' });
        return;
      }
      void readPickedFile(file).then(finish);
    });
    input.addEventListener('cancel', () => finish({ status: 'cancelled' }));

    document.body.appendChild(input);
    input.click();
  });
}
