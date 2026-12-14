import { useEffect, useState } from 'react';
import {
  Animated,
  Platform,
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
import { Surface } from '../v3/Surface';
import { HeaderIcon } from '../v3/HeaderIcon';
import { colors, fills, iconSize, radii, spacing } from '../../theme/tokens';
import { usePressFeedback, useReducedMotion, useSharedShimmer } from '../../motion';
import { v3 } from '../../theme/v3';
import { useTextScale } from '../../hooks/useTextScale';
import { useResponsive } from '../../hooks/useResponsive';
import { primeSpeech, speak, speakCard, stopSpeaking } from '../../services/tts';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { LevelCode, VocabWord } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
import { recordIsDue, recordStateName } from '../../services/memory/model/record';

/** Prototype page measure: 760px, with Home allowed the 980px wide canvas. */
export const PAGE_MAX = 760;

export function V4Screen({
  title,
  brand,
  back,
  actions,
  children,
  tabClearance = false,
  bottomClearance,
  footer,
  overlay,
  maxWidth = PAGE_MAX,
}: {
  title?: string;
  brand?: boolean;
  back?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
  tabClearance?: boolean;
  /** A route's own minimum for the room under its last row (see Screen). */
  bottomClearance?: number;
  footer?: React.ReactNode;
  /** A receipt that floats over the page (the toast), never inside the scroll. */
  overlay?: React.ReactNode;
  maxWidth?: number;
}) {
  return (
    <Screen
      scroll
      gutter
      tabClearance={tabClearance}
      bottomClearance={bottomClearance}
      contentMaxWidth={maxWidth}
      header={<PageHeader title={title} brand={brand} back={back} actions={actions} maxWidth={maxWidth} />}
      footer={footer}
      overlay={overlay}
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
  const now = Math.round(clamped * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now }}
      // React Native Web maps `accessibilityValue` to nothing, so every meter
      // shipped as a progress bar with no value: a screen reader heard the
      // label and then a bar it could not place. The `aria-*` props reach the
      // DOM on web and are ignored on native, which keeps the object above.
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={now}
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

/**
 * The developer-build pill (plan 5.8, `LabTag`).
 *
 * It exists on the two lab routes only. A lab is a bench, not a product screen,
 * and a tester who landed there needs one sign that says so before the controls
 * under test. It carries no role: it is a label, not a control.
 */
export function LabTag({ label = 'Developer build' }: { label?: string }) {
  return (
    <View
      testID="lab-tag"
      style={{
        borderRadius: radii.pill,
        paddingHorizontal: 10,
        height: 24,
        justifyContent: 'center',
        backgroundColor: colors.warningSoft,
      }}
    >
      <AppText variant="caption" weight="semibold" style={{ color: colors.warning }}>
        {label}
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
  // Three figures are one row, not two and an orphan. At 320 the old auto
  // basis wrapped the third figure onto a line of its own and left it stranded
  // under two neighbours; an equal third keeps the strip reading as a row. The
  // phone-only rule leaves tablet and desktop exactly as they were.
  const threeAcross = items.length === 3 && !largeText && width < 768;
  return (
    <View style={{ flexDirection: 'row', gap: 20, flexWrap: 'wrap' }}>
      {items.map((item) => (
        <View
          key={item.label}
          style={{
            minWidth: threeAcross ? 56 : 72,
            gap: 1,
            flexGrow: items.length >= 4 || threeAcross ? 1 : 0,
            // A two-across label has no room for words like “Scheduled” at
            // 200%; one full-width row per statistic keeps every word whole.
            flexBasis: largeText
              ? '100%'
              : fourAcross
                ? '20%'
                : items.length >= 4
                  ? '40%'
                  : threeAcross
                    ? 0
                    : 'auto',
          }}
        >
          <AppText variant="displayS" weight="bold" style={{ ...v3.type.stat }}>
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
  icon,
  rtl = false,
  subtitleLanguage,
  testID,
}: {
  title: string;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  icon?: React.ComponentProps<typeof Icon>['name'];
  rtl?: boolean;
  subtitleLanguage?: string;
  testID?: string;
}) {
  // A pressed row settles a fraction and dims a touch, on the same damped
  // spring as every other control. Lists used to jump straight to 70% opacity,
  // which read as a flicker rather than a press.
  const press = usePressFeedback({ scale: 0.99 });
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
  return (
    <Animated.View style={press.style}>
      <HapticPressable
        testID={testID}
        // A row is deliberately silent on a tap: the screens it lives on never
        // asked for a cue on navigation, and `none` says that instead of guessing.
        intent="none"
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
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
    </Animated.View>
  );
}

export function WordRow({
  word,
  memory,
  saved,
  master,
  showStatus = true,
  onSave,
  onPress,
}: {
  word: VocabWord;
  memory?: EngineRecord;
  saved?: boolean;
  /**
   * Save or unsave this word from the row itself (5.0, B14). It is a second
   * control beside the row button, never inside it: two 44 px targets, and the
   * row's own name stays its visible content.
   */
  onSave?: () => void;
  /**
   * Whether the row ends with its memory-state tag. A list that is already
   * about one state (a due queue, a saved list) leaves it off: the same word
   * was carrying a badge that repeated the page's own condition on every row.
   */
  showStatus?: boolean;
  /**
   * The Phase 9 verdict, computed by the screen from the word's evidence. It is
   * passed in rather than recomputed here: mastery is one definition in one
   * place, and a row must not disagree with the filter that showed it.
   * Absent means the caller had no state to consult, and the row falls back to
   * the stored record rather than inventing an answer.
   */
  master?: boolean;
  onPress: () => void;
}) {
  // One state name (5.1.0): `recordStateName` reads the engine record, and a
  // caller that already knows the word is mastered says so through `master`.
  const status: 'New' | 'Mastered' | 'Due' | string = !memory?.introducedAt
    ? 'New'
    : (master ?? false)
      ? 'Mastered'
      : recordIsDue(memory)
        ? 'Due'
        : recordStateName(memory);
  const bookmarkGlyph = saved && !onSave;
  const row = (
    <Row
      testID="word-row"
      title={word.en}
      subtitle={word.fa}
      subtitleLanguage="fa"
      onPress={onPress}
      right={
        showStatus || bookmarkGlyph ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {bookmarkGlyph ? (
              <Icon name="bookmark-simple" size={iconSize.sm} color={colors.primary} weight="fill" />
            ) : null}
            {showStatus ? (
              <Tag tone={status === 'Due' ? 'accent' : status === 'Mastered' ? 'success' : 'quiet'}>
                {status}
              </Tag>
            ) : null}
          </View>
        ) : undefined
      }
    />
  );
  if (!onSave) return row;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      <View style={{ flex: 1, minWidth: 0 }}>{row}</View>
      <IconButton
        icon="bookmark-simple"
        // Fill is the one state weight in the pack: a saved word reads solid.
        iconWeight={saved ? 'fill' : 'regular'}
        size="md"
        accessibilityLabel={saved ? `Remove ${word.en} from saved` : `Save ${word.en}`}
        onPress={onSave}
      />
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

/**
 * One quiet row of secondary links.
 *
 * The owner's rule for 4.4 is one obvious action per screen: everything else
 * sits below it, in a single quiet row, or behind it. A link here is text, not
 * a button — no fill, no glyph, no lift — but it keeps a 44px target and wraps
 * onto its own line at 200% text instead of running past the page edge.
 */
export function QuietLinks({
  links,
}: {
  links: { label: string; onPress: () => void; testID?: string }[];
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        columnGap: 20,
        rowGap: 0,
        alignItems: 'center',
      }}
    >
      {links.map((link) => (
        <HapticPressable
          key={link.label}
          testID={link.testID}
          // A quiet link is deliberately silent on a tap, like a row. It states
          // the same role as `Row`, the app's other navigation control: a button
          // role is what makes it a keyboard stop and what the 44px target check
          // measures, so a quiet row is never a mouse-only door.
          intent="none"
          onPress={link.onPress}
          accessibilityRole="button"
          style={({ pressed }) => ({
            minHeight: 44,
            justifyContent: 'center',
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <AppText variant="bodySm" weight="semibold" tone="accent">
            {link.label}
          </AppText>
        </HapticPressable>
      ))}
    </View>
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

/**
 * The section gap a stack page uses.
 *
 * Mobile settled on one 28px rhythm in 4.4.2. Tablet and desktop keep the gap
 * they shipped with, because this release does not redesign the wide layout:
 * the value is read here, once, instead of being copied into seven screens.
 */
export function useSectionGap(wideGap = 18): number {
  const { mobile } = useResponsive();
  return mobile ? spacing.section : wideGap;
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
