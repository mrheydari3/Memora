import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '../Icon';
import { AppText } from '../AppText';
import { Surface } from './Surface';
import { ListDivider } from './ListDivider';
import { useTextScale } from '../../hooks/useTextScale';
import { useResponsive } from '../../hooks/useResponsive';
import { alpha, colors, fills, iconSize, radii, typography } from '../../theme/tokens';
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
  // This release refines the phone. Tablet and desktop keep the wide layout
  // they shipped with until their own pass, so every geometry difference below
  // is read from one flag instead of leaking into both.
  const { mobile } = useResponsive();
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

        <AppText
          variant={mobile ? 'headline' : undefined}
          weight={mobile ? 'semibold' : 'bold'}
          style={mobile ? { letterSpacing: -0.3 } : { ...v3.type.headlineMd }}
          numberOfLines={large ? 4 : 2}
        >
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
              // The label wraps. At 320 three cells share 240px and a
              // single-line clamp printed "Words s…", "Lessons…", "Ready t…".
              // The cell reserves a two-line label plus its figure, so the three
              // numbers share one baseline even when one label needs the second
              // line. The label and the value stay siblings: the row's own
              // accessible content reads them in order.
              ...(mobile ? { minHeight: typography.caption.lineHeight * 2 + 22, justifyContent: 'space-between' } : {}),
            }}
          >
            <AppText variant="caption" tone="tertiary">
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

/**
 * A chapter title and its pane.
 *
 * 4.4.2 removed the last visible v3 drift here: the title is the same
 * `SectionTitle` headline every other screen draws (20px, sentence case, no
 * uppercase label), and the pane is the 24px v4 pane instead of the older 22px
 * card. A setting group now reads as one row of the app, not as its own room.
 */
export function SettingsChapter({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const { mobile } = useResponsive();
  return (
    <View style={mobile ? { gap: 10 } : undefined}>
      {mobile ? (
        <AppText variant="headline" headingLevel={2} style={{ letterSpacing: -0.3 }}>
          {label}
        </AppText>
      ) : (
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
      )}
      <Surface tone="pane" radius={mobile ? 'pane' : 'card'} padding="none" style={{ overflow: 'hidden' }}>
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
  /** Kept for the call sites: no divider is drawn, so the flag changes nothing. */
  last?: boolean;
  /** Replaces the composed name when a flow queries an exact label. */
  accessibilityLabel?: string;
  /** Disclosure state for a row that opens a menu or a dialog. */
  ariaExpanded?: boolean;
  ariaHasPopup?: 'menu' | 'dialog';
  /** A stable handle for geometry checks; the row shape itself is unchanged. */
  testID?: string;
};

/**
 * One settings line: the v4 row geometry, with the settings roles kept.
 *
 * A 34px tile at the same 10px radius as `Row`, a 15/600 title, a 13px
 * description and an optional right-aligned state. The row is 56px minimum, so
 * a settings list and a dictionary list share one rhythm; the state sits in the
 * trailing column at every width instead of dropping under the subtitle at 320.
 * Rows that do something are buttons; switch rows stay inert containers so the
 * switch owns the press. No divider is drawn: the v4 language separates rows by
 * spacing and fill, and a settings group is one pane, not a stack of boxes.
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
  testID,
}: LineProps) {
  const [hovered, setHovered] = useState(false);
  const { largeText: large } = useTextScale();
  const { mobile } = useResponsive();

  const content = (
    <>
      {/* Both glyphs are decoration: hidden from the tree, they cannot leak
          into the row's visible text and break its accessible name. */}
      <View
        testID="settings-tile"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width: mobile ? 34 : 40,
          height: mobile ? 34 : 40,
          borderRadius: mobile ? radii.micro : v3.radii.tile,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: mobile ? fills.tile : colors.surfaceControl,
          flexShrink: 0,
        }}
      >
        <Icon name={icon} size={iconSize.lg} color={tone} />
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        {/* Neither line is clamped. A row's description is prose a reader may
            need whole, and a clamp turns a long sentence into a cut with no
            ellipsis once a narrower engine measures it. The row grows instead;
            the 56px minimum keeps the list rhythm. */}
        <AppText variant="body" weight="semibold">
          {title}
        </AppText>
        {subtitle && (
          <AppText
            testID="settings-row-description"
            variant="bodySm"
            tone="muted"
            style={{ marginTop: 2 }}
          >
            {subtitle}
          </AppText>
        )}
        {/* At large text the state moves under the label. Beside it, the tile,
            the state and the switch left 45px for a title at 320px. */}
        {value && large ? (
          <AppText variant="caption" tone="tertiary" style={{ marginTop: 2 }}>
            {value}
          </AppText>
        ) : null}
      </View>

      {value && !large ? (
        <AppText variant="caption" tone="tertiary" style={{ flexShrink: 0 }}>
          {value}
        </AppText>
      ) : null}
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

  // One row, one line of structure: tile, text column, state. The row never
  // wraps. `flexWrap` here stacked the tile above the label on a narrow engine,
  // made each row 159px tall, and the taller rows then ran over the next
  // section's heading. The state moves inside the text column at large text
  // instead, so nothing competes with the label for width.
  const baseStyle = {
    minHeight: mobile ? 56 : 64,
    paddingHorizontal: 16,
    paddingVertical: mobile ? 10 : 12,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  };

  return (
    <View>
      {onPress ? (
        <Pressable
          testID={testID}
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
          testID={testID}
          style={baseStyle}
          {...(accessibilityLabel
            ? { accessible: true, accessibilityLabel, accessibilityRole: 'text' as const }
            : {})}
        >
          {content}
        </View>
      )}

      {/* The divider belongs to the wide layout, which this release leaves as
          it was; the phone separates rows by spacing instead. */}
      {!mobile && !last ? <ListDivider inset="tile" /> : null}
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
