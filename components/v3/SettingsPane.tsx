import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Icon } from '../Icon';
import { AppText } from '../AppText';
import { Surface } from './Surface';
import { ListDivider } from './ListDivider';
import { useTextScale } from '../../hooks/useTextScale';
import { alpha, colors, iconSize, radii } from '../../theme/tokens';
import { v3 } from '../../theme/v3';

type IconName = React.ComponentProps<typeof Icon>['name'];

const NUMERIC = { fontVariant: ['tabular-nums'] as const };

export type SettingsHeroStatus = {
  label: string;
  tone?: 'success' | 'accent' | 'muted';
};

export type SettingsHeroProps = {
  eyebrow: string;
  status: SettingsHeroStatus;
  title: string;
  description: string;
  ledger: { label: string; value: string }[];
  testID?: string;
};

/**
 * The settings hero — the raised card face the index and Game already use.
 *
 * An eyebrow and a live status pill sit above the page's subject, one sentence
 * explains it, and a three-cell inset ledger answers the three questions the
 * page exists for. Values may run to two lines: a 320px phone gives each cell
 * about 85px, and "20 new · 80 total" must not be clipped to "20 new · 80…".
 */
export function SettingsHero({
  eyebrow,
  status,
  title,
  description,
  ledger,
  testID,
}: SettingsHeroProps) {
  const { largeText: large } = useTextScale();
  const statusTone = status.tone ?? 'success';
  const statusColour =
    statusTone === 'success'
      ? colors.success
      : statusTone === 'accent'
        ? colors.primary
        : colors.onSurfaceVariant;

  return (
    <Surface tone="scene" testID={testID} style={{ gap: 16 }}>
      <View style={{ gap: 6 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: large ? 'wrap' : 'nowrap',
          }}
        >
          <AppText
            variant="label"
            weight="semibold"
            tone="accent"
            className="uppercase"
            style={{ letterSpacing: 0.6 }}
          >
            {eyebrow}
          </AppText>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: radii.pill,
              backgroundColor:
                statusTone === 'muted' ? colors.surfaceControl : alpha(statusColour, 0.12),
            }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: radii.pill,
                backgroundColor: statusColour,
              }}
            />
            <AppText variant="caption" tone={statusTone === 'muted' ? 'muted' : statusTone}>
              {status.label}
            </AppText>
          </View>
        </View>

        <AppText weight="bold" style={v3.type.headlineMd} numberOfLines={large ? 4 : 2}>
          {title}
        </AppText>
        <AppText variant="bodySm" tone="muted">
          {description}
        </AppText>
      </View>

      <Surface
        tone="inset"
        radius="control"
        padding="none"
        style={{
          flexDirection: large ? 'column' : 'row',
          paddingVertical: 12,
          paddingHorizontal: 12,
          gap: 12,
        }}
      >
        {ledger.map((cell, index) => (
          <View
            key={cell.label}
            style={{
              flex: large ? undefined : 1,
              width: large ? '100%' : undefined,
              minWidth: 0,
            }}
          >
            <AppText variant="caption" tone="tertiary" numberOfLines={1}>
              {cell.label}
            </AppText>
            <AppText
              variant="body"
              weight="semibold"
              numberOfLines={2}
              style={[NUMERIC, { marginTop: 2 }]}
            >
              {cell.value}
            </AppText>
          </View>
        ))}
      </Surface>
    </Surface>
  );
}

/** A chapter title and its pane; the pane's radius matches a deck card. */
export function SettingsChapter({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View>
      <AppText
        variant="label"
        weight="semibold"
        tone="tertiary"
        headingLevel={2}
        className="uppercase"
        style={{ letterSpacing: 0.6, marginBottom: 10, paddingHorizontal: 4 }}
      >
        {label}
      </AppText>
      <Surface tone="pane" radius="card" padding="none" style={{ overflow: 'hidden' }}>
        {children}
      </Surface>
    </View>
  );
}

type LineProps = {
  icon: IconName;
  /** The glyph's colour; the tile itself stays a quiet control fill. */
  tone?: string;
  title: string;
  subtitle?: string;
  /** A short right-aligned state, e.g. "On" or the scheduler's name. */
  value?: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  /** The last row in a pane draws no divider. */
  last?: boolean;
  /** Replaces the composed name when a flow queries an exact label. */
  accessibilityLabel?: string;
  /** Disclosure state for a row that opens a menu or a dialog. */
  ariaExpanded?: boolean;
  ariaHasPopup?: 'menu' | 'dialog';
};

/**
 * One settings line, v3: a 40px tile, a 15/600 title, a 13px subtitle and an
 * optional state. Titles and subtitles may run to two and three lines; below
 * 360px the state stacks under the subtitle so a long title keeps its width.
 * Rows that do something are buttons with a 64px minimum target; switch rows
 * stay inert containers so the switch owns the press.
 *
 * The divider starts at the title, not the card edge, so a pane reads as one
 * group instead of a stack of separate boxes.
 */
export function SettingsLine({
  icon,
  tone = colors.primary,
  title,
  subtitle,
  value,
  onPress,
  trailing,
  last = false,
  accessibilityLabel,
  ariaExpanded,
  ariaHasPopup,
}: LineProps) {
  const [hovered, setHovered] = useState(false);
  const { largeText: large } = useTextScale();
  const { width } = useWindowDimensions();
  // A right-aligned value can squeeze a long title below 360px. Stack it
  // under the subtitle there so the title keeps the width it needs.
  const stackedValue = width < 360;

  const content = (
    <>
      {/* Both glyphs are decoration: hidden from the tree, they cannot leak
          into the row's visible text and break its accessible name. */}
      <View
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width: 40,
          height: 40,
          borderRadius: v3.radii.tile,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surfaceControl,
          flexShrink: 0,
        }}
      >
        <Icon name={icon} size={iconSize.lg} color={tone} />
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body" weight="semibold" numberOfLines={large ? 4 : 2}>
          {title}
        </AppText>
        {subtitle && (
          <AppText
            variant="bodySm"
            tone="muted"
            numberOfLines={large ? 8 : 3}
            style={{ marginTop: 2 }}
          >
            {subtitle}
          </AppText>
        )}
        {stackedValue && value && (
          <AppText
            variant="caption"
            tone="tertiary"
            numberOfLines={2}
            style={{ marginTop: 4 }}
          >
            {value}
          </AppText>
        )}
      </View>

      {!stackedValue && value && (
        <AppText variant="caption" tone="tertiary" numberOfLines={1}>
          {value}
        </AppText>
      )}
      {trailing}
      {onPress && (
        <View
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Icon name="caret-right" size={iconSize.lg} color={colors.outline} />
        </View>
      )}
    </>
  );

  const baseStyle = {
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  };

  return (
    <View>
      {onPress ? (
        <Pressable
          onPress={onPress}
          onHoverIn={() => setHovered(true)}
          onHoverOut={() => setHovered(false)}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityState={ariaExpanded === undefined ? undefined : { expanded: ariaExpanded }}
          {...(ariaExpanded === undefined ? {} : { 'aria-expanded': ariaExpanded })}
          {...(ariaHasPopup ? { 'aria-haspopup': ariaHasPopup } : {})}
          style={[baseStyle, hovered ? { backgroundColor: alpha(colors.surfaceControl, 0.5) } : null]}
        >
          {content}
        </Pressable>
      ) : (
        // A row that only reports a value is not a button, and must not pretend
        // to be one. When it carries a label it is one labelled group, so a
        // screen reader reads the fact once instead of three fragments.
        <View
          style={baseStyle}
          {...(accessibilityLabel
            ? { accessible: true, accessibilityLabel, accessibilityRole: 'text' as const }
            : {})}
        >
          {content}
        </View>
      )}

      {!last && (
        <ListDivider inset="tile" />
      )}
    </View>
  );
}

/** A quiet closing note: one glyph and a caption, never another card. */
export function SettingsFootnote({
  icon,
  children,
}: {
  icon: IconName;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        paddingHorizontal: 4,
      }}
    >
      <View style={{ paddingTop: 1 }}>
        <Icon name={icon} size={iconSize.sm} color={colors.outline} />
      </View>
      <AppText variant="caption" tone="tertiary" style={{ flexShrink: 1 }}>
        {children}
      </AppText>
    </View>
  );
}
