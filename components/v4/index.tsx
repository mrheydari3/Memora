import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type DimensionValue,
  type ViewStyle,
} from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../AppText';
import { Button } from '../Button';
import { IconButton } from '../IconButton';
import { Screen } from '../Screen';
import { Icon } from '../Icon';
import { PageHeader } from '../v3/PageHeader';
import { HapticPressable } from '../haptics/HapticPressable';
import { Menu } from '../menu';
import type { AnchorRect, MenuAction } from '../menu';
import { Surface } from '../v3/Surface';
import { HeaderIcon } from '../v3/HeaderIcon';
import { colors, fills, iconSize, radii, spacing } from '../../theme/tokens';
import { usePressFeedback, useReducedMotion, useSharedShimmer } from '../../motion';
import { useLongPress } from '../haptics/useLongPress';
import { deliverInteraction } from '../../services/interaction-runtime';
import { v3 } from '../../theme/v3';
import { useTextScale } from '../../hooks/useTextScale';
import { primeSpeech, speak, speakCard, stopSpeaking } from '../../services/tts';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { LevelCode, Memory, VocabWord } from '../../services/engines/types';
import { isMastered, isDue } from '../../services/engines/memory';

/** Prototype page measure: 760px, with Home allowed the 980px wide canvas. */
export const PAGE_MAX = 760;

export function V4Screen({
  title,
  brand,
  back,
  actions,
  children,
  tabClearance = false,
  footer,
  maxWidth = PAGE_MAX,
}: {
  title?: string;
  brand?: boolean;
  back?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
  tabClearance?: boolean;
  footer?: React.ReactNode;
  maxWidth?: number;
}) {
  return (
    <Screen
      scroll
      gutter
      tabClearance={tabClearance}
      contentMaxWidth={maxWidth}
      header={<PageHeader title={title} brand={brand} back={back} actions={actions} maxWidth={maxWidth} />}
      footer={footer}
      animate
    >
      {children}
    </Screen>
  );
}

export function Pane({
  children,
  tone = 'pane',
  style,
  testID,
}: {
  children: React.ReactNode;
  tone?: 'scene' | 'pane' | 'inset' | 'control';
  style?: ViewStyle | ViewStyle[];
  testID?: string;
}) {
  return (
    <Surface tone={tone} style={style} testID={testID}>
      {children}
    </Surface>
  );
}

/**
 * A loading region with the same box as the content it replaces.
 *
 * The group holds its space for a short beat before drawing: a fast storage
 * read never flashes placeholders. One shared shimmer drives every block, and
 * reduced motion draws flat blocks instead. Placeholder blocks are hidden from
 * assistive tech; the container announces a single busy progressbar.
 */
export function SkeletonGroup({
  children,
  label = 'Loading content',
  delay = 300,
  gap = 0,
  testID = 'skeleton-group',
}: {
  children: React.ReactNode;
  label?: string;
  delay?: number;
  /** The section rhythm of the content being replaced. */
  gap?: number;
  testID?: string;
}) {
  const [shown, setShown] = useState(delay <= 0);

  useEffect(() => {
    if (delay <= 0) {
      setShown(true);
      return undefined;
    }
    const timer = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(timer);
  }, [delay]);

  if (!shown) return null;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      aria-busy
      style={{ gap }}
    >
      {children}
    </View>
  );
}

/** A single placeholder block. It never carries text, so it is hidden from AT. */
export function SkeletonBlock({
  width = '100%',
  height = 14,
  radius = 6,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: ViewStyle | ViewStyle[];
}) {
  const shimmer = useSharedShimmer();
  const reduced = useReducedMotion();
  const [boxWidth, setBoxWidth] = useState(0);
  const sweepWidth = Math.max(48, boxWidth * 0.6);
  const translateX = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-sweepWidth, boxWidth + sweepWidth],
  });

  return (
    <View
      testID="skeleton-block"
      aria-hidden
      onLayout={(event) => setBoxWidth(event.nativeEvent.layout.width)}
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: fills.tile,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {!reduced && boxWidth > 0 ? (
        <Animated.View
          testID="skeleton-shimmer"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            width: sweepWidth,
            backgroundColor: colors.hairlineGhost,
            transform: [{ translateX }],
          }}
        />
      ) : null}
    </View>
  );
}

export function SkeletonText({
  lines = 2,
  lineHeight = 10,
  gap = 8,
  lastLineWidth = '62%',
  style,
}: {
  lines?: number;
  lineHeight?: number;
  gap?: number;
  lastLineWidth?: DimensionValue;
  style?: ViewStyle | ViewStyle[];
}) {
  return (
    <View style={[{ gap }, style]}>
      {Array.from({ length: lines }).map((_, index) => (
        <SkeletonBlock
          key={index}
          height={lineHeight}
          radius={lineHeight / 2}
          width={index === lines - 1 && lines > 1 ? lastLineWidth : '100%'}
        />
      ))}
    </View>
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <AppText variant="label" tone="tertiary" style={{ textTransform: 'uppercase', letterSpacing: 1.1 }}>
      {children}
    </AppText>
  );
}

export function SectionTitle({
  children,
  meta,
  level = 2,
}: {
  children: React.ReactNode;
  meta?: React.ReactNode;
  level?: 1 | 2 | 3;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
      }}
    >
      <AppText variant="headline" headingLevel={level} style={{ letterSpacing: -0.3 }}>
        {children}
      </AppText>
      {meta ? (
        // At 200% a long qualifier can be wider than the column. Let it wrap on
        // its own line instead of running past the page edge.
        <AppText variant="caption" tone="tertiary" style={{ flexShrink: 1, minWidth: 0 }}>
          {meta}
        </AppText>
      ) : null}
    </View>
  );
}

export function Meter({
  value,
  label,
  color = colors.primary,
  height = 8,
}: {
  value: number;
  label: string;
  color?: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{ height, borderRadius: radii.pill, backgroundColor: fills.track, overflow: 'hidden' }}
    >
      <View style={{ width: `${clamped * 100}%`, height: '100%', backgroundColor: color }} />
    </View>
  );
}

export function ProgressRail({
  label,
  segments,
}: {
  label: string;
  segments: { value: number; color: string; label: string }[];
}) {
  const total = Math.max(1, segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', gap: 3, height: 10 }}
    >
      {segments.map((segment) => (
        <View
          key={segment.label}
          style={{
            flex: Math.max(0.0001, segment.value / total),
            height: '100%',
            borderRadius: radii.pill,
            backgroundColor: segment.color,
          }}
        />
      ))}
    </View>
  );
}

export function Tag({
  children,
  tone = 'quiet',
  icon,
}: {
  children: React.ReactNode;
  tone?: 'quiet' | 'accent' | 'success' | 'warning' | 'error';
  icon?: React.ComponentProps<typeof Icon>['name'];
}) {
  const map = {
    quiet: { bg: fills.tile, fg: colors.onSurfaceVariant },
    accent: { bg: colors.accentActive, fg: colors.primary },
    success: { bg: colors.successSoft, fg: colors.success },
    warning: { bg: colors.warningSoft, fg: colors.warning },
    error: { bg: colors.errorSoft, fg: colors.error },
  }[tone];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: map.bg,
        borderRadius: radii.pill,
        paddingHorizontal: 10,
        paddingVertical: 5,
        alignSelf: 'flex-start',
        maxWidth: '100%',
      }}
    >
      {icon ? <Icon name={icon} size={iconSize.sm} color={map.fg} /> : null}
      <AppText variant="caption" weight="semibold" style={{ color: map.fg, flexShrink: 1 }}>
        {children}
      </AppText>
    </View>
  );
}

export function LevelBadge({ code }: { code: LevelCode }) {
  const tone = {
    A1: colors.success,
    A2: colors.info,
    B1: colors.primary,
    B2: colors.secondary,
    C1: colors.warning,
  }[code];
  return (
    <View
      style={{
        backgroundColor: fills.tile,
        borderRadius: radii.micro,
        paddingHorizontal: 9,
        paddingVertical: 3,
        alignSelf: 'flex-start',
      }}
    >
      <AppText variant="caption" weight="bold" style={{ color: tone }}>
        {code}
      </AppText>
    </View>
  );
}

export function StatStrip({ items }: { items: { value: string | number; label: string }[] }) {
  const { width } = useWindowDimensions();
  const { largeText } = useTextScale();
  const fourAcross = items.length >= 4 && width >= 700 && !largeText;
  return (
    <View style={{ flexDirection: 'row', gap: 20, flexWrap: 'wrap' }}>
      {items.map((item) => (
        <View
          key={item.label}
          style={{
            minWidth: 72,
            gap: 1,
            flexGrow: items.length >= 4 ? 1 : 0,
            // A two-across label has no room for words like “Scheduled” at
            // 200%; one full-width row per statistic keeps every word whole.
            flexBasis: largeText ? '100%' : fourAcross ? '20%' : items.length >= 4 ? '40%' : 'auto',
          }}
        >
          <AppText variant="title" weight="bold" style={{ ...v3.type.stat }}>
            {item.value}
          </AppText>
          <AppText variant="caption" tone="tertiary">
            {item.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

export function Row({
  title,
  subtitle,
  right,
  onPress,
  onLongPress,
  icon,
  rtl = false,
  subtitleLanguage,
  accessibilityLabel,
  testID,
}: {
  title: string;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  /** An optional held action; a quick tap never reaches it. */
  onLongPress?: () => void;
  icon?: React.ComponentProps<typeof Icon>['name'];
  rtl?: boolean;
  subtitleLanguage?: string;
  /** Overrides the row's own content as the control's name. */
  accessibilityLabel?: string;
  testID?: string;
}) {
  // A pressed row settles a fraction and dims a touch, on the same damped
  // spring as every other control. Lists used to jump straight to 70% opacity,
  // which read as a flicker rather than a press.
  const press = usePressFeedback({ scale: 0.99 });
  // The optional held action. Its settle is drawn here, on an animated node, so
  // it can never be applied to a static style that would never repaint.
  const longPress = useLongPress({
    onLongPress: onLongPress ?? NO_SECOND_ACTION,
    enabled: Boolean(onLongPress),
  });
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 56,
        paddingVertical: 8,
        width: '100%',
      }}
    >
      {icon ? (
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: radii.micro,
            backgroundColor: fills.tile,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} size={iconSize.lg} color={colors.onSurfaceVariant} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <AppText
          variant="body"
          weight="semibold"
          {...(rtl ? { language: 'fa' } : {})}
          style={rtl ? { textAlign: 'left' } : undefined}
        >
          {title}
        </AppText>
        {typeof subtitle === 'string' ? (
          <AppText
            variant="caption"
            tone="tertiary"
            {...(subtitleLanguage ? { language: subtitleLanguage } : {})}
            style={{ textAlign: 'left' }}
          >
            {subtitle}
          </AppText>
        ) : (
          subtitle
        )}
      </View>
      {right ?? <Icon name="caret-right" size={iconSize.lg} color={colors.outline} />}
    </View>
  );
  if (!onPress) return body;
  const row = (
    <HapticPressable
      testID={testID}
      // A row is deliberately silent on a tap: the screens it lives on never
      // asked for a cue on navigation, and `none` says that instead of guessing.
      intent="none"
      onPress={onPress}
      pressGuard={onLongPress ? longPress.consume : undefined}
      onPressIn={(event) => {
        press.onPressIn();
        longPress.onPressIn(event);
      }}
      onPressOut={() => {
        press.onPressOut();
        longPress.onPressOut();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      /*
       * The row's name is its visible content. A synthesized `${title}. ${subtitle}`
       * label left out the status tag beside it, so axe saw a name that contradicted
       * the pixels ("hi. سلام" over a row that also read "New"). Letting the row name
       * itself keeps title, translation and state in the same accessible name.
       */
      style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}
    >
      {body}
    </HapticPressable>
  );

  return (
    <Animated.View style={press.style}>
      {/* The hold's settle is a second animated node, and only a row that has a
          held action carries it. */}
      {onLongPress ? <Animated.View style={longPress.style}>{row}</Animated.View> : row}
    </Animated.View>
  );
}

const NO_SECOND_ACTION = () => {};

type MeasurableRow = {
  measureInWindow?: (
    callback: (x: number, y: number, width: number, height: number) => void
  ) => void;
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
};

export function WordRow({
  word,
  memory,
  saved,
  master,
  onPress,
  onToggleSaved,
}: {
  word: VocabWord;
  memory?: Memory;
  saved?: boolean;
  /**
   * The Phase 9 verdict, computed by the screen from the word's evidence. It is
   * passed in rather than recomputed here: mastery is one definition in one
   * place, and a row must not disagree with the filter that showed it.
   * Absent means the caller had no state to consult, and the row falls back to
   * the stored record rather than inventing an answer.
   */
  master?: boolean;
  onPress: () => void;
  /**
   * The quick action a held row offers: save or unsave the word. The menu it
   * opens is the app's own sheet/panel, not a browser one, so a phone and a
   * desktop get the same list. A quick tap still opens the word.
   */
  onToggleSaved?: () => void;
}) {
  const settings = useSettingsStore((store) => store.settings);
  const rowRef = useRef<React.ComponentRef<typeof View>>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  // The menu is mounted on first use, not on every row of a 60-row list.
  const [actionsReady, setActionsReady] = useState(false);
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);

  const actions = useMemo<MenuAction[]>(() => {
    const list: MenuAction[] = [];
    if (onToggleSaved) {
      list.push({
        key: 'saved',
        label: saved ? 'Remove from saved' : 'Save word',
        // Fill is the pack's one state weight: a saved word reads solid.
        icon: 'bookmark-simple',
        onPress: onToggleSaved,
      });
    }
    if (settings.ttsEnabled) {
      list.push({
        key: 'speak',
        label: 'Play pronunciation',
        icon: 'speaker-high',
        onPress: () => {
          void speak({ text: word.en, language: settings.ttsFrontVoiceLang });
        },
      });
    }
    return list;
  }, [onToggleSaved, saved, settings.ttsEnabled, settings.ttsFrontVoiceLang, word.en]);

  const canHold = actions.length > 0;

  const openActions = () => {
    // The hold is a real gesture: one cue for it, on the same layer as a tap.
    deliverInteraction({ intent: 'chooser.open', target: 'row:actions', modality: 'gesture' });
    setActionsReady(true);
    const node = rowRef.current as unknown as MeasurableRow | null;
    if (node?.getBoundingClientRect) {
      const box = node.getBoundingClientRect();
      setAnchor({ x: box.left, y: box.top, width: box.width, height: box.height });
      setActionsOpen(true);
      return;
    }
    if (node?.measureInWindow) {
      node.measureInWindow((x, y, width, height) => {
        setAnchor({ x, y, width, height });
        setActionsOpen(true);
      });
      return;
    }
    setAnchor({ x: 0, y: 0, width: 0, height: 0 });
    setActionsOpen(true);
  };

  const status = !memory?.introducedAt
    ? 'New'
    : (master ?? isMastered(memory))
      ? 'Mastered'
      : isDue(memory)
        ? 'Due'
        : memory.state;
  return (
    <View ref={rowRef} collapsable={false}>
      <Row
        testID="word-row"
        title={word.en}
        subtitle={word.fa}
        subtitleLanguage="fa"
        onPress={onPress}
        onLongPress={canHold ? openActions : undefined}
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {saved ? (
              <Icon
                name="bookmark-simple"
                size={iconSize.sm}
                color={colors.primary}
                weight="fill"
              />
            ) : null}
            <Tag tone={status === 'Due' ? 'accent' : status === 'Mastered' ? 'success' : 'quiet'}>
              {status}
            </Tag>
          </View>
        }
      />
      {actionsReady ? (
        <Menu
          open={actionsOpen}
          onClose={() => setActionsOpen(false)}
          anchorRect={anchor}
          // The word is the menu's subject, so its name says what these actions
          // belong to without repeating the row's status.
          label={`Actions for ${word.en}`}
          title={word.en}
          subtitle={word.fa}
          actions={actions}
        />
      ) : null}
    </View>
  );
}

export function SearchEntry({ onPress, label = 'Search English or Persian' }: { onPress: () => void; label?: string }) {
  const press = usePressFeedback({ scale: 0.99 });
  return (
    <Animated.View style={press.style}>
      <HapticPressable
        intent="none"
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 46,
          paddingHorizontal: 14,
          borderRadius: radii.control,
          backgroundColor: fills.control,
          opacity: pressed ? 0.9 : 1,
        })}
      >
        <Icon name="magnifying-glass" size={iconSize.lg} color={colors.outline} />
        <AppText variant="body" tone="tertiary" style={{ flex: 1 }}>
          {label}
        </AppText>
        <Icon name="caret-right" size={iconSize.md} color={colors.outline} />
      </HapticPressable>
    </Animated.View>
  );
}

export function AudioButton({
  text,
  backText,
  side = 'front',
  label = 'Play pronunciation',
  small = false,
  auto = false,
  onError,
}: {
  text: string;
  /** When whole-card reading is on, speak this side after the front. */
  backText?: string;
  side?: 'front' | 'back';
  label?: string;
  small?: boolean;
  auto?: boolean;
  /**
   * Lift the failure to the screen when the action row has no room to grow.
   * The caller then owns placement; this button draws no floating notice.
   */
  onError?: (message: string | null) => void;
}) {
  const settings = useSettingsStore((store) => store.settings);
  const [failed, setFailed] = useState<string | null>(null);

  const run = async (): Promise<string | null> => {
    if (!settings.ttsEnabled) return null;
    const frontLanguage = settings.ttsFrontVoiceLang;
    const backLanguage = settings.ttsBackVoiceLang;
    const language = side === 'back' ? backLanguage : frontLanguage;
    const result =
      backText && settings.ttsReadWholeCard
        ? await speakCard({
            frontText: text,
            backText,
            frontLanguage,
            backLanguage,
            wholeCard: true,
          })
        : await speak({ text, language });
    if (result.ok || result.reason === 'cancelled' || result.reason === 'disabled') return null;
    return result.message ?? 'Speech unavailable on this device.';
  };

  const play = () => {
    setFailed(null);
    void run().then((message) => {
      setFailed(message);
    });
  };

  useEffect(() => {
    onError?.(failed);
  }, [failed, onError]);

  useEffect(() => {
    let active = true;
    setFailed(null);
    // Load the voices before a thumb lands: iOS only starts an utterance that
    // exists inside the tap, so the catalogue cannot be fetched on the tap.
    if (settings.ttsEnabled) primeSpeech();
    if (!auto || !settings.ttsEnabled || !settings.ttsAutoPlay) {
      return () => {
        void stopSpeaking();
      };
    }
    void run().then((message) => {
      if (active && message) setFailed(message);
    });
    return () => {
      active = false;
      // A card change or leaving the screen must never leave the old card
      // talking over the next one.
      void stopSpeaking();
    };
    // The settings values below are the complete playback contract.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    auto,
    text,
    backText,
    side,
    settings.ttsEnabled,
    settings.ttsAutoPlay,
    settings.ttsReadWholeCard,
    settings.ttsFrontVoiceLang,
    settings.ttsBackVoiceLang,
  ]);

  return (
    <View style={{ alignItems: 'center', gap: 4, position: 'relative', zIndex: 60 }}>
      <IconButton
        icon={settings.ttsEnabled ? 'speaker-high' : 'speaker-slash'}
        size={small ? 'sm' : 'md'}
        accessibilityLabel={settings.ttsEnabled ? label : `${label} — Text-to-Speech is off`}
        disabled={!settings.ttsEnabled}
        onPress={play}
      />
      {failed && !onError ? (
        // Manual playback in a header has no room for an in-flow sentence. This
        // notice belongs to the icon, so the 44px action row keeps its width.
        // Screens with room lift the message through `onError` and draw it
        // below the row, where it cannot cover the card.
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            width: 220,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: radii.micro,
            backgroundColor: colors.surfaceContainerHighest,
          }}
        >
          <AppText
            variant="caption"
            tone="warning"
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            {failed}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

export function SavedButton({
  saved,
  onPress,
}: {
  saved: boolean;
  onPress: () => void;
}) {
  return (
    <IconButton
      icon="bookmark-simple"
      // Fill is the one state weight in the pack: a saved word reads solid, an
      // unsaved one outline. The accessible name carries the meaning either way.
      iconWeight={saved ? 'fill' : 'regular'}
      size="md"
      accessibilityLabel={saved ? 'Remove from saved' : 'Save word'}
      onPress={onPress}
    />
  );
}

export function EmptyPanel({
  title,
  body,
  action,
  icon,
}: {
  title: string;
  body: string;
  action?: { label: string; onPress: () => void };
  /**
   * One glyph from the app's own set, saying what is missing before the title
   * says it in words. It is decoration: the title is the label, so an empty
   * state never depends on a picture to be understood.
   */
  icon?: React.ComponentProps<typeof Icon>['name'];
}) {
  return (
    <Pane tone="inset" style={{ alignItems: 'center', gap: 8, paddingVertical: 28 }}>
      {icon ? (
        <View
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: 40,
            height: 40,
            borderRadius: radii.control,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: fills.tile,
            marginBottom: 2,
          }}
        >
          <Icon name={icon} size={iconSize.lg} color={colors.outline} />
        </View>
      ) : null}
      <AppText variant="body" weight="semibold" align="center">
        {title}
      </AppText>
      <AppText variant="bodySm" tone="muted" align="center" style={{ maxWidth: 420 }}>
        {body}
      </AppText>
      {action ? (
        <View style={{ marginTop: 8, minWidth: 180 }}>
          <Button label={action.label} onPress={action.onPress} size="md" />
        </View>
      ) : null}
    </Pane>
  );
}

export function TwoColumn({ children }: { children: [React.ReactNode, React.ReactNode] }) {
  const wide = useWide();
  if (!wide) {
    return (
      <View style={{ gap: 24 }}>
        {children[0]}
        {children[1]}
      </View>
    );
  }
  return (
    <View style={styles.twoColumn}>
      <View style={styles.twoColumnMain}>{children[0]}</View>
      <View style={styles.twoColumnSide}>{children[1]}</View>
    </View>
  );
}

export function useWide() {
  const [wide, setWide] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 900
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setWide(window.innerWidth >= 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return wide;
}

export { AppText, HeaderIcon, Button, Icon, colors, fills, radii, spacing, iconSize };
export type { LevelCode };

const styles = StyleSheet.create({
  twoColumn: {
    flexDirection: 'row',
    gap: 24,
    alignItems: 'flex-start',
    flexWrap: 'wrap',
  },
  twoColumnMain: { flexGrow: 3, flexShrink: 1, flexBasis: 520, minWidth: 0, width: '100%' },
  twoColumnSide: { flexGrow: 2, flexShrink: 1, flexBasis: 300, minWidth: 0, width: '100%' },
});
