import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

/** At and above this effective scale the shell stops sizing for 12px captions. */
export const LARGE_TEXT_SCALE = 1.5;

/**
 * The browser's text-only scale.
 *
 * Chrome's font-size setting and the 200% audit both change the root font size
 * without changing the CSS viewport, so rem-based AppText grows while
 * `useWindowDimensions().width` stays at 390. Native reports its scale directly.
 */
function readWebTextScale(): number {
  if (typeof document === 'undefined') return 1;
  const root = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(root) && root > 0 ? root / 16 : 1;
}

export function useTextScale() {
  const { fontScale } = useWindowDimensions();
  const [webScale, setWebScale] = useState(readWebTextScale);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const update = () => setWebScale(readWebTextScale());
    update();
    window.addEventListener('resize', update);
    // A reader who raises the browser's text size does not always produce a
    // resize event (it is a root font-size change), so the root is watched too:
    // the shell must learn about large text the moment it becomes large.
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
    // A root font-size change the app did not make itself (a browser's
    // "text only" zoom, a reader's minimum-font setting) can land in a shadow
    // root or a user stylesheet, where no attribute of `html` changes. The body
    // grows as the text does, so its box is the second witness: when the body
    // resizes, the scale is read again. Without it a 200 % reader stays on the
    // small-text branch, and that branch clamps the wordmark.
    const box = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    box?.observe(document.body);
    // WebKit reports neither a mutation nor a body resize for a text-only zoom
    // applied from outside the app, so the root font size is also read on a slow
    // tick. Two computed-style reads a second cost nothing next to a layout, and
    // they are the only witness Safari gives.
    const tick = window.setInterval(update, 1000);
    return () => {
      window.removeEventListener('resize', update);
      observer.disconnect();
      box?.disconnect();
      window.clearInterval(tick);
    };
  }, []);

  const scale = Platform.OS === 'web' ? webScale : Math.max(1, fontScale ?? 1);
  return { largeText: scale >= LARGE_TEXT_SCALE };
}
