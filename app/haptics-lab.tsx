/**
 * Haptic Lab — a development-only bench for the iOS web switch layer.
 *
 * Nothing here is product UI and nothing here ships: the route renders a
 * redirect unless the build was made with the lab flag on (`EXPO_PUBLIC_MEMORA_
 * HAPTIC_LAB=1`) or it is a development server. A production export has neither,
 * so `/haptics-lab` is not reachable there.
 *
 * Why a screen instead of a test: a tick is hardware. Every claim this project
 * can make on a laptop is about wiring — one action per press, one control per
 * press, nothing mounted when it should not be. The three device-confirmed
 * methods, and the real buttons that now use one of them, have to be pressed by
 * a thumb.
 *
 * What the screen offers:
 *   - the three confirmed methods, separately: a bare native switch, a switch
 *     under a transparent direct-touch overlay (the production layer), and a
 *     visible switch driven by a separate trusted label;
 *   - the production primitives: primary and secondary buttons, an icon button,
 *     a header control, and the four review ratings;
 *   - enabled and disabled states, side by side;
 *   - the haptics preference, which must silence everything when off;
 *   - the detected capability, so the page states which path this device has;
 *   - a counter per control and the live layer decision, so a press that fires
 *     twice is visible instead of felt.
 */
import { useCallback, useMemo, useState } from 'react';
import { Redirect, useRouter } from 'expo-router';
import { View } from 'react-native';
import { AppText } from '../components/AppText';
import { Button } from '../components/Button';
import { IconButton } from '../components/IconButton';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { ActionButton } from '../components/v3/ActionButton';
import { HeaderIcon } from '../components/v3/HeaderIcon';
import { PageHeader } from '../components/v3/PageHeader';
import { Screen } from '../components/Screen';
import { RatingButtons } from '../components/RatingButtons';
import { LabTag, QuietLinks } from '../components/v4';
import { HapticLabContext } from '../components/haptics/HapticLabContext';
import { VisibleNativeSwitch } from '../components/haptics/NativeSwitchOverlay';
import { useHapticSwitchLayer } from '../components/haptics/HapticPressable';
import {
  HAPTIC_SWITCH_ROLLOUT,
  currentWebHapticProbe,
  describeSwitchLayer,
  isIosWeb,
} from '../services/haptics-web';
import { interactionCapability } from '../services/interaction-runtime';
import { useSettingsStore } from '../store/useSettingsStore';
import { colors, fills, radii, spacing } from '../theme/tokens';

/** A development server, or an export built with the lab flag. */
const LAB_BUILD = __DEV__ || process.env.EXPO_PUBLIC_MEMORA_HAPTIC_LAB === '1';

export default function HapticLabRoute() {
  if (!LAB_BUILD) return <Redirect href="/home" />;
  return (
    <HapticLabContext.Provider value>
      <HapticLab />
    </HapticLabContext.Provider>
  );
}

function useCounters() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [log, setLog] = useState<string[]>([]);

  const record = useCallback((name: string) => {
    setCounts((current) => ({ ...current, [name]: (current[name] ?? 0) + 1 }));
    setLog((current) => [`${name}`, ...current].slice(0, 5));
  }, []);

  const total = useMemo(
    () => Object.values(counts).reduce((sum, value) => sum + value, 0),
    [counts]
  );

  return { counts, record, log, total };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <AppText variant="caption" weight="semibold" tone="tertiary" style={{ letterSpacing: 0.6 }}>
        {title.toUpperCase()}
      </AppText>
      {children}
    </View>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        gap: 12,
        padding: spacing.gutter,
        borderRadius: radii.control,
        backgroundColor: colors.surface,
      }}
    >
      {children}
    </View>
  );
}

/** One row: what was pressed, and how many times. */
function CountLine({ label, count, testID }: { label: string; count: number; testID?: string }) {
  return (
    <View
      testID={testID}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
    >
      <AppText variant="bodySm" tone="muted" style={{ flex: 1 }}>
        {label}
      </AppText>
      <AppText variant="bodySm" weight="semibold" testID={testID ? `${testID}-count` : undefined}>
        {count}
      </AppText>
    </View>
  );
}

function HapticLab() {
  const router = useRouter();
  const { counts, record, log, total } = useCounters();
  const layer = useHapticSwitchLayer();
  const probe = useMemo(() => currentWebHapticProbe(), []);
  const hapticsEnabled = useSettingsStore((state) => state.settings.hapticsEnabled !== false);
  const updateSettings = useSettingsStore((state) => state.update);

  return (
    <Screen
      scroll
      gutter
      header={
        <PageHeader
          title="Haptic lab"
          leading={
            <HeaderIcon
              icon="arrow-left"
              label="Back to Home"
              onPress={() => router.replace('/home')}
            />
          }
          actions={<LabTag />}
        />
      }
    >
      <View testID="haptic-lab" style={{ gap: spacing.section, paddingBottom: spacing.section }}>
        <Section title="Layer">
          <Card>
            <AppText variant="body" weight="semibold">
              {layer.active ? 'Switch layer mounted' : 'Switch layer not mounted'}
            </AppText>
            <AppText variant="bodySm" tone="muted">
              {describeSwitchLayer(layer.reason)}
            </AppText>
            <View testID="haptic-lab-state" style={{ gap: 6 }}>
              <AppText variant="bodySm" weight="semibold" testID="lab-decision">
                {layer.reason}
              </AppText>
              <AppText variant="caption" tone="tertiary">
                iOS web {String(isIosWeb(probe))} · rollout {HAPTIC_SWITCH_ROLLOUT} · capability{' '}
                {interactionCapability()}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <AppText variant="body" weight="medium">
                  Haptic feedback
                </AppText>
                <AppText variant="caption" tone="tertiary">
                  {hapticsEnabled ? 'On — the layer is allowed' : 'Off — the layer is removed'}
                </AppText>
              </View>
              <ToggleSwitch
                value={hapticsEnabled}
                onToggle={(value) => updateSettings({ hapticsEnabled: value })}
                accessibilityLabel="Haptic feedback"
              />
            </View>
          </Card>
        </Section>

        <Section title="Method 1 — native switch">
          <Card>
            <AppText variant="bodySm" tone="muted">
              A bare switch. Flip it: the tick, if there is one, comes from the system control and
              not from this app.
            </AppText>
            <VisibleNativeSwitch testID="lab-native-switch" />
          </Card>
        </Section>

        <Section title="Method 3 — trusted label">
          <Card>
            <AppText variant="bodySm" tone="muted">
              The switch on the left, activated only by the label beside it. This is the method the
              production layer prefers, because a label carries no role of its own.
            </AppText>
            <VisibleNativeSwitch
              testID="lab-trusted-label"
              withLabel
              labelText="Press the label"
              labelColour={colors.primary}
            />
          </Card>
        </Section>

        <Section title="Production buttons">
          <Card>
            <Button label="Primary button" onPress={() => record('primary')} />
            <Button
              label="Secondary button"
              variant="secondary"
              onPress={() => record('secondary')}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconButton
                icon="star"
                accessibilityLabel="Icon button"
                onPress={() => record('icon')}
              />
              <HeaderIcon
                icon="plus"
                label="Header control"
                onPress={() => record('header')}
              />
              <ActionButton
                label="Action pill"
                icon="check"
                tone="quiet"
                fullWidth={false}
                onPress={() => record('action')}
              />
            </View>
            <CountLine label="primary" count={counts.primary ?? 0} testID="count-primary" />
            <CountLine label="secondary" count={counts.secondary ?? 0} testID="count-secondary" />
            <CountLine label="icon" count={counts.icon ?? 0} testID="count-icon" />
            <CountLine label="header" count={counts.header ?? 0} testID="count-header" />
            <CountLine label="action pill" count={counts.action ?? 0} testID="count-action" />
          </Card>
        </Section>

        <Section title="Review ratings">
          <Card>
            <AppText variant="bodySm" tone="muted">
              The four controls the study screen shows after a reveal. Each asks for its own weight:
              Again is firm, Hard is soft, Good is the lightest, Easy settles.
            </AppText>
            <RatingButtons
              previews={[
                { rating: 1, label: '1m' },
                { rating: 2, label: '6m' },
                { rating: 3, label: '1d' },
                { rating: 4, label: '4d' },
              ]}
              onRate={(value) => record(`rating ${value}`)}
              testID="lab-rating"
            />
            <CountLine
              label="ratings"
              count={
                (counts['rating 1'] ?? 0) +
                (counts['rating 2'] ?? 0) +
                (counts['rating 3'] ?? 0) +
                (counts['rating 4'] ?? 0)
              }
              testID="count-ratings"
            />
          </Card>
        </Section>

        <Section title="Disabled">
          <Card>
            <AppText variant="bodySm" tone="muted">
              A disabled control must be silent and must do nothing. Press these: the counters below
              stay at zero.
            </AppText>
            <Button label="Disabled button" disabled onPress={() => record('disabled button')} />
            <View style={{ gap: 12 }}>
              <IconButton
                icon="star"
                accessibilityLabel="Disabled icon button"
                disabled
                onPress={() => record('disabled icon')}
              />
              {/* The four tiles keep the full card width: sharing a line with
                  the icon left them 42px wide at 320, under the 44px rule. */}
              <RatingButtons
                previews={[]}
                disabled
                onRate={(value) => record(`disabled rating ${value}`)}
                testID="lab-rating-disabled"
              />
            </View>
            <CountLine
              label="disabled presses"
              count={
                (counts['disabled button'] ?? 0) +
                (counts['disabled icon'] ?? 0) +
                (counts['disabled rating 1'] ?? 0) +
                (counts['disabled rating 2'] ?? 0) +
                (counts['disabled rating 3'] ?? 0) +
                (counts['disabled rating 4'] ?? 0)
              }
              testID="count-disabled"
            />
          </Card>
        </Section>

        <Section title="Diagnostics">
          <Card>
            <CountLine label="all presses" count={total} testID="count-total" />
            <View style={{ gap: 4 }} testID="lab-log">
              {log.length === 0 ? (
                <AppText variant="caption" tone="tertiary">
                  No presses yet.
                </AppText>
              ) : (
                log.map((entry, index) => (
                  <AppText key={`${entry}-${index}`} variant="caption" tone="muted">
                    {entry}
                  </AppText>
                ))
              )}
            </View>
          </Card>
        </Section>

        <Section title="On the phone">
          <Card>
            <AppText variant="bodySm" tone="muted">
              Open this page in Safari, then install it and open it from the icon. Tap each control
              once and watch for exactly one increment. A control that ticks twice, or increments
              twice, is the failure this bench exists to catch.
            </AppText>
            <AppText variant="caption" tone="tertiary">
              A tick is hardware. Nothing on this screen can prove one; only your thumb can.
            </AppText>
            <View
              style={{
                height: 1,
                backgroundColor: fills.track,
                borderRadius: radii.pill,
              }}
            />
            <AppText variant="caption" tone="tertiary">
              user agent: {probe.userAgent ?? 'unknown'}
            </AppText>
          </Card>
        </Section>

        {/* The bench keeps one way out beside the header's back control, so a
            tester who scrolled to the last counter is never stranded (C10). */}
        <QuietLinks
          links={[
            { label: 'Back to Today', onPress: () => router.replace('/home'), testID: 'lab-back-to-today' },
          ]}
        />
      </View>
    </Screen>
  );
}
