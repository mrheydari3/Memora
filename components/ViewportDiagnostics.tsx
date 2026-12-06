/**
 * The installed-window read-out.
 *
 * Every number here is read *on the phone, in the installed window*, because
 * that is the only place the question exists: a desktop browser never lays a
 * page out short of its screen, so Chromium can confirm that this panel renders
 * and can say nothing at all about the geometry it reports.
 *
 * It is reachable only from a variant document. `scripts/build-variants.mjs`
 * writes `window.__MEMORA_VARIANT__` into the five experimental documents under
 * `/v/…`; production's `index.html` does not, so `useViewportDiagnostics`
 * returns at once there and nothing below is ever mounted, measured or drawn.
 *
 * The owner's gesture: tap the Memora mark in the app bar five times quickly
 * (or open any variant with `?diag=1` on a desktop). Nothing is stored and no
 * setting is written.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '../theme/tokens';
import { AppText } from './AppText';

export type VariantFlag = {
  key: string;
  label: string;
  title: string;
  changes: string;
  statusBar: string | null;
  viewportFit: string;
  rootHeight: string;
  commit: string;
};

type FlaggedWindow = Window & { __MEMORA_VARIANT__?: Partial<VariantFlag> };

/** Taps on the brand mark that open the panel, and how close together. */
const TAPS = 5;
const TAP_INTERVAL_MS = 900;

export function readVariantFlag(): VariantFlag | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const flag = (window as FlaggedWindow).__MEMORA_VARIANT__;
  if (!flag || typeof flag.key !== 'string') return null;
  return {
    key: flag.key,
    label: flag.label ?? flag.key,
    title: flag.title ?? '',
    changes: flag.changes ?? '',
    statusBar: flag.statusBar ?? null,
    viewportFit: flag.viewportFit ?? 'unknown',
    rootHeight: flag.rootHeight ?? '100%',
    commit: flag.commit ?? 'unknown',
  };
}

/**
 * Whether the panel is open — and never anything at all in a production
 * document, where the flag is absent and no listener is attached.
 */
export function useViewportDiagnostics(): { open: boolean; flag: VariantFlag | null; toggle: () => void } {
  const flag = useMemo(readVariantFlag, []);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!flag || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const query = new URLSearchParams(window.location.search);
    if (query.get('diag') === '1') setOpen(true);

    let taps = 0;
    let lastTap = 0;
    const onPointerDown = (event: Event) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('[data-testid="brand-mark"]')) return;
      const now = Date.now();
      taps = now - lastTap <= TAP_INTERVAL_MS ? taps + 1 : 1;
      lastTap = now;
      if (taps < TAPS) return;
      taps = 0;
      setOpen((value) => !value);
    };
    // Capture, so the bar's own press handling cannot swallow the count.
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [flag]);

  const toggle = useCallback(() => setOpen((value) => !value), []);
  return { open: open && Boolean(flag), flag, toggle };
}

type Row = { label: string; value: string };

const round = (value: number) => Math.round(value * 10) / 10;
const box = (element: Element | null) => {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return `x ${round(rect.left)} y ${round(rect.top)} w ${round(rect.width)} h ${round(rect.height)}`;
};

/** One pass over every number the repair brief asks for. */
function read(flag: VariantFlag, insets: { top: number; right: number; bottom: number; left: number }, probes: HTMLDivElement[]): Row[] {
  const viewport = window.visualViewport;
  const screenHeight = window.screen?.height ?? 0;
  const dock = document.querySelector('[role="tablist"]');
  const header = document.querySelector('[data-testid="page-header-bar"]');
  const dockBottom = dock ? dock.getBoundingClientRect().bottom : null;
  const dockTop = dock ? dock.getBoundingClientRect().top : null;
  const standalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone ||
      window.matchMedia?.('(display-mode: standalone)').matches
  );

  return [
    { label: 'variant', value: `${flag.label} · ${flag.title}` },
    { label: 'changes', value: flag.changes },
    {
      label: 'document',
      value: `status-bar ${flag.statusBar ?? '(absent)'} · viewport-fit ${flag.viewportFit} · root ${flag.rootHeight}`,
    },
    { label: 'commit', value: flag.commit },
    { label: 'standalone', value: `${standalone} · display-mode ${window.matchMedia?.('(display-mode: standalone)').matches}` },
    { label: 'screen', value: `${round(window.screen?.width ?? 0)} × ${round(screenHeight)}` },
    { label: 'inner', value: `${round(window.innerWidth)} × ${round(window.innerHeight)}` },
    { label: 'root', value: box(document.getElementById('root')) ?? 'missing' },
    {
      label: 'visual',
      value: viewport
        ? `${round(viewport.width)} × ${round(viewport.height)} · offset ${round(viewport.offsetTop)}/${round(viewport.offsetLeft)} · scale ${round(viewport.scale)}`
        : 'unavailable',
    },
    {
      label: 'insets',
      value: `top ${round(insets.top)} · right ${round(insets.right)} · bottom ${round(insets.bottom)} · left ${round(insets.left)}`,
    },
    { label: 'header', value: box(header) ?? 'missing' },
    { label: 'dock', value: box(dock) ?? 'missing' },
    {
      label: 'band under dock',
      value: dockBottom === null ? 'missing' : `${round(screenHeight - dockBottom)}`,
    },
    {
      label: 'band under root',
      value: (() => {
        const root = document.getElementById('root');
        return root ? `${round(screenHeight - root.getBoundingClientRect().bottom)}` : 'missing';
      })(),
    },
    { label: 'dock top', value: dockTop === null ? 'missing' : `${round(dockTop)}` },
    {
      label: 'root units',
      value: probes.length === 2 ? `100vh ${round(probes[0].getBoundingClientRect().height)} · 100lvh ${round(probes[1].getBoundingClientRect().height)}` : 'measuring',
    },
    { label: 'keyboard', value: viewport ? `visual ${round(viewport.height)}` : 'unavailable' },
  ];
}

export function ViewportDiagnostics({ flag, onClose }: { flag: VariantFlag; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<Row[]>([]);
  const probes = useRef<HTMLDivElement[]>([]);

  // Two throwaway boxes: the units themselves, measured on the device. Variant
  // D is only interpretable next to these numbers.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const make = (height: string) => {
      const element = document.createElement('div');
      element.style.cssText = `position:fixed;top:0;left:-9999px;width:1px;height:${height};visibility:hidden;pointer-events:none`;
      document.body.appendChild(element);
      return element;
    };
    probes.current = [make('100vh'), make('100lvh')];
    return () => {
      for (const element of probes.current) element.remove();
      probes.current = [];
    };
  }, []);

  const measure = useCallback(() => {
    if (Platform.OS !== 'web') return;
    setRows(read(flag, insets, probes.current));
  }, [flag, insets]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    measure();
    const interval = window.setInterval(measure, 500);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    window.visualViewport?.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('scroll', measure);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('scroll', measure);
    };
  }, [measure]);

  return (
    <View
      testID="viewport-diagnostics"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 999,
        padding: spacing.screen / 2,
      }}
    >
      <View
        style={{
          maxHeight: '68%',
          overflow: 'hidden',
          borderRadius: radii.pane,
          backgroundColor: colors.surfaceContainer,
          padding: spacing.screen / 2,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText variant="label" weight="semibold">
            viewport · {flag.label}
          </AppText>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Hide viewport read-out"
            hitSlop={12}
          >
            <AppText variant="caption" tone="accent">
              hide · 5× mark
            </AppText>
          </Pressable>
        </View>
        <ScrollView style={{ marginTop: 6 }} showsVerticalScrollIndicator>
          {rows.map((row) => (
            <View key={row.label} style={{ flexDirection: 'row', gap: 8, paddingVertical: 1 }}>
              <AppText variant="caption" tone="tertiary" style={{ width: 104 }}>
                {row.label}
              </AppText>
              <AppText variant="caption" style={{ flex: 1 }}>
                {row.value}
              </AppText>
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}
