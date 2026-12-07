/**
 * The shell's one viewport authority.
 *
 * Every place that anchors something to an edge of the box — the app bar's top,
 * the dock's bottom, the body's clearance, a sheet's padding — reads this hook
 * instead of `useSafeAreaInsets` directly. That is what keeps the two edges from
 * being compensated twice: the platform insets and the box they apply to are
 * resolved together, in one place, by `resolveViewportInsets`.
 *
 * The measurements are re-read on resize, on rotation, on `visualViewport`
 * resize (the keyboard) and when the document becomes visible again — a PWA
 * restored from the background can come back with a different viewport without
 * ever firing a resize on the page.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  readInstalledWindow,
  readViewportMetrics,
  resolveViewportInsets,
  type ViewportInsets,
  type ViewportMetrics,
} from '../services/viewport';

const UNMEASURED: ViewportMetrics = {
  layoutHeight: null,
  screenHeight: null,
  rootHeight: null,
  visualHeight: null,
  visualOffsetTop: null,
};

export function useViewportInsets(): ViewportInsets {
  const insets = useSafeAreaInsets();
  const [metrics, setMetrics] = useState<ViewportMetrics>(UNMEASURED);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const measure = () => {
      setMetrics(readViewportMetrics());
      setInstalled(readInstalledWindow());
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    window.visualViewport?.addEventListener('resize', measure);
    document.addEventListener('visibilitychange', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      document.removeEventListener('visibilitychange', measure);
    };
  }, []);

  return resolveViewportInsets(insets, metrics, installed);
}
