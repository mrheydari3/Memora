import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { tabBar } from '../theme/tokens';

/**
 * The floating dock's height as it is drawn.
 *
 * The token is the bar's `min-height`; the rendered pill is a pixel or two taller
 * because of its rim, and that difference is what leaves a last row peeking under
 * the bar. On web the bar is in the DOM, so this measures it and re-measures when
 * the box changes; everywhere else the token is the drawn height.
 *
 * A page uses it for clearance, never for layout: the number only decides how
 * much empty room sits after the last row.
 */
export function useTabBarHeight(): number {
  const [height, setHeight] = useState(tabBar.height);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const measure = () => {
      const bar = document.querySelector('[role="tablist"]');
      const next = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
      if (next > 0) setHeight((current) => (current === next ? current : next));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    document.addEventListener('visibilitychange', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      document.removeEventListener('visibilitychange', measure);
    };
  }, []);

  return height;
}
