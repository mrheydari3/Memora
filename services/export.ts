/**
 * Cross-platform JSON export.
 *
 * `Share.share` is available on native but is a no-op on browsers without the
 * Web Share API (desktop Chrome, most desktop Firefox), so web downloads a file
 * instead of silently doing nothing.
 */

import { Platform, Share } from 'react-native';

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'memora-export';
}

/**
 * Write one JSON file and return the name it was written under.
 *
 * The caller reports that name: "Backup exported." alone leaves the learner
 * unable to connect the line with the file in their downloads (plan §3.9.2).
 */
export async function exportJson(fileName: string, data: unknown): Promise<string> {
  const json = JSON.stringify(data, null, 2);

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeFileName(fileName)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Revoking synchronously can cancel the download before the browser has
    // read the blob (Safari/Firefox). Give it a tick, then release the URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return `${safeFileName(fileName)}.json`;
  }

  await Share.share({ message: json, title: `${safeFileName(fileName)}.json` });
  return `${safeFileName(fileName)}.json`;
}
