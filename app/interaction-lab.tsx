/**
 * Unified Interaction Lab — a development-only bench for the interaction engine.
 *
 * Nothing here ships. The route redirects unless the bundle is a development
 * server or was exported with `EXPO_PUBLIC_MEMORA_INTERACTION_LAB=1`, and
 * `tests/boot/phase14-interaction-lab.spec.ts` proves a production export has no
 * lab at this address.
 *
 * Why a screen instead of a test: a tick is hardware. A laptop can prove wiring —
 * one command per press, one cue per accepted interaction, no overlay on a silent
 * control, no duplicate modal feedback — and that is what the counters and the
 * diagnostic panel show. It cannot prove that a phone vibrated, so the last
 * section asks a person to say so, and only that answer may set the
 * `device-verified` claim.
 *
 * The bench uses the real components, not replicas: the same Button, IconButton,
 * ToggleSwitch, Chip, ActionButton, RatingButtons and the same destination icons
 * the dock renders.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Redirect, useRouter } from 'expo-router';
import { View } from 'react-native';
import { AppText } from '../components/AppText';
import { Button } from '../components/Button';
import { IconButton } from '../components/IconButton';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { Chip } from '../components/Chip';
import { Screen } from '../components/Screen';
import { PageHeader } from '../components/v3/PageHeader';
import { HeaderIcon } from '../components/v3/HeaderIcon';
import { ActionButton } from '../components/v3/ActionButton';
import { RatingButtons } from '../components/RatingButtons';
import { HapticPressable } from '../components/haptics/HapticPressable';
import { HapticLabContext } from '../components/haptics/HapticLabContext';
import { DestinationIcon } from '../components/icons/DestinationIcon';
import { DESTINATIONS } from '../components/icons/registry';
import {
  deliverInteraction,
  interactionCapability,
  interactionPreferences,
  interactionRecord,
  resetCapabilityForTests,
} from '../services/interaction-runtime';
import { describeCapability } from '../services/interaction/capabilities';
import type { DiagnosticsSnapshot } from '../services/interaction/diagnostics';
import { useSettingsStore } from '../store/useSettingsStore';
import { colors, fills, radii, spacing } from '../theme/tokens';

/** A development server, or an export built with the lab flag. */
const LAB_BUILD = __DEV__ || process.env.EXPO_PUBLIC_MEMORA_INTERACTION_LAB === '1';

export default function InteractionLabRoute() {
  if (!LAB_BUILD) return <Redirect href="/home" />;
  return (
    <HapticLabContext.Provider value>
      <InteractionLab />
    </HapticLabContext.Provider>
  );
}

/** Re-render on any diagnostics change, without a global press subscription. */
function useSnapshot(): DiagnosticsSnapshot {
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot>(() => interactionRecord.snapshot());
  useEffect(() => {
    const update = () => setSnapshot(interactionRecord.snapshot());
    const unsubscribe = interactionRecord.subscribe(update);
    update();
    return unsubscribe;
  }, []);
  return snapshot;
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

function Card({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <View
      testID={testID}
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

function Line({ label, value, testID }: { label: string; value: string | number; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
      <AppText variant="bodySm" tone="muted" style={{ flex: 1 }}>
        {label}
      </AppText>
      <AppText variant="bodySm" weight="semibold" testID={testID}>
        {String(value)}
      </AppText>
    </View>
  );
}

function InteractionLab() {
  const router = useRouter();
  const snapshot = useSnapshot();
  const hapticsEnabled = useSettingsStore((state) => state.settings.hapticsEnabled !== false);
  const animatedIcons = useSettingsStore((state) => state.settings.animatedIconsEnabled !== false);
  const motionPreference = useSettingsStore((state) =>
    state.settings.motionPreference === 'reduced' ? 'reduced' : 'system'
  );
  const updateSettings = useSettingsStore((state) => state.update);

  const capability = useMemo(() => {
    resetCapabilityForTests();
    return interactionCapability();
  }, []);
  const preferences = interactionPreferences();

  const [chipOn, setChipOn] = useState(false);

  const runOutcome = useCallback((intent: 'outcome.correct' | 'outcome.incorrect') => {
    deliverInteraction({ intent, target: 'lab-outcome', modality: 'outcome', outcome: intent === 'outcome.correct' ? 'correct' : 'incorrect' });
  }, []);

  return (
    <Screen
      scroll
      gutter
      header={
        <PageHeader
          title="Interaction lab"
          leading={
            <HeaderIcon icon="arrow-back" label="Back to Home" onPress={() => router.replace('/home')} />
          }
        />
      }
    >
      <View testID="interaction-lab" style={{ gap: spacing.section, paddingBottom: spacing.section }}>
        <Section title="Capability">
          <Card testID="lab-capability">
            <Line label="capability" value={capability} testID="lab-capability-value" />
            <AppText variant="bodySm" tone="muted">
              {describeCapability(capability)}
            </AppText>
            <Line label="haptic preference" value={hapticsEnabled ? 'on' : 'off'} />
            <Line label="animated icons" value={animatedIcons ? 'on' : 'off'} />
            <Line label="motion preference" value={motionPreference} />
            <Line label="OS reduced motion" value={preferences.osReducedMotion ? 'yes' : 'no'} />
            <Line
              label="device verified (this session)"
              value={snapshot.deviceVerified ? 'yes' : 'not verified'}
              testID="lab-device-verified"
            />
          </Card>
        </Section>

        <Section title="Counters">
          <Card testID="lab-counters">
            <Line label="accepted interactions" value={snapshot.counters.accepted} testID="count-accepted" />
            <Line label="duplicate deliveries" value={snapshot.counters.duplicates} testID="count-duplicates" />
            <Line label="haptics dispatched" value={snapshot.counters.hapticsDispatched} testID="count-haptics" />
            <Line
              label="haptics system-managed (switch)"
              value={snapshot.counters.hapticsSystemManaged}
              testID="count-system-managed"
            />
            <Line label="motion started" value={snapshot.counters.motionsStarted} testID="count-motion" />
            <Line label="colour applied" value={snapshot.counters.coloursApplied} testID="count-colour" />
            <Line label="failures" value={snapshot.counters.failures} testID="count-failures" />
          </Card>
        </Section>

        <Section title="Live diagnostics">
          <Card testID="lab-diagnostics">
            {snapshot.records.length === 0 ? (
              <AppText variant="caption" tone="tertiary">
                No interactions yet.
              </AppText>
            ) : (
              snapshot.records.slice(0, 10).map((record) => (
                <View key={record.id} testID="lab-record" style={{ gap: 2 }}>
                  <AppText variant="bodySm" weight="semibold">
                    {record.id} · {record.intent} · {record.phase}
                  </AppText>
                  <AppText variant="caption" tone="tertiary">
                    {record.modality} · {record.target}
                    {record.durationMs === null ? '' : ` · ${record.durationMs}ms`}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    haptic {record.channels.haptic.status}
                    {record.channels.haptic.reason ? ` (${record.channels.haptic.reason})` : ''} · motion{' '}
                    {record.channels.motion.status}
                    {record.channels.motion.reason ? ` (${record.channels.motion.reason})` : ''} · colour{' '}
                    {record.channels.colour.status}
                  </AppText>
                </View>
              ))
            )}
          </Card>
        </Section>

        <Section title="Destinations">
          <Card testID="lab-destinations">
            <AppText variant="bodySm" tone="muted">
              The five destination icons, driven by the same channel the dock uses. Press one: exactly
              one icon may move.
            </AppText>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              {DESTINATIONS.map((destination) => (
                <HapticPressable
                  key={destination}
                  intent="nav.goto"
                  target={`tab:${destination}`}
                  onPress={() => undefined}
                  accessibilityRole="button"
                  accessibilityLabel={`Animate ${destination}`}
                  testID={`lab-destination-${destination}`}
                  style={{
                    alignItems: 'center',
                    gap: 6,
                    minWidth: 56,
                    minHeight: 56,
                    padding: 8,
                    borderRadius: radii.control,
                    backgroundColor: fills.tile,
                  }}
                >
                  <DestinationIcon name={destination} color={colors.primary} size={24} />
                </HapticPressable>
              ))}
            </View>
          </Card>
        </Section>

        <Section title="Production controls">
          <Card testID="lab-controls">
            <Button label="Primary button" onPress={() => undefined} />
            <Button label="Secondary button" variant="secondary" onPress={() => undefined} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconButton icon="star" accessibilityLabel="Icon button" onPress={() => undefined} />
              <HeaderIcon icon="add" label="Header control" onPress={() => undefined} />
              <ActionButton label="Action pill" icon="check" tone="quiet" fullWidth={false} onPress={() => undefined} />
            </View>
            <Chip
              label="Filter"
              active={chipOn}
              onPress={() => {
                setChipOn((on) => !on);
              }}
            />
            <ToggleSwitch
              value={hapticsEnabled}
              onToggle={(value) => updateSettings({ hapticsEnabled: value })}
              accessibilityLabel="Haptic feedback"
              intent="preference.change"
            />
          </Card>
        </Section>

        <Section title="Silent control — must never tick">
          <Card testID="lab-silent">
            <AppText variant="bodySm" tone="muted">
              A control that declares `intent=&quot;none&quot;`: it acts, and asks for nothing. On iOS
              web the switch overlay must not even be mounted here — the counter below must stay at
              zero and the diagnostics row must read `intent-silent`.
            </AppText>
            <HapticPressable
              intent="none"
              onPress={() => undefined}
              accessibilityRole="button"
              accessibilityLabel="Silent control"
              testID="lab-silent-control"
              style={{
                minHeight: 48,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radii.control,
                backgroundColor: fills.control,
              }}
            >
              <AppText variant="body" weight="semibold">
                Act silently
              </AppText>
            </HapticPressable>
          </Card>
        </Section>

        <Section title="Outcomes">
          <Card testID="lab-outcomes">
            <AppText variant="bodySm" tone="muted">
              An outcome is only claimable with a real result. These two carry one; the engine refuses
              an outcome intent without it, which is what stops a success animation before a correct
              answer exists.
            </AppText>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <ActionButton label="Real correct" icon="check" tone="quiet" onPress={() => runOutcome('outcome.correct')} />
              </View>
              <View style={{ flex: 1 }}>
                <ActionButton label="Real incorrect" icon="close" tone="quiet" onPress={() => runOutcome('outcome.incorrect')} />
              </View>
            </View>
            <RatingButtons previews={[]} onRate={() => undefined} testID="lab-rating" />
          </Card>
        </Section>

        <Section title="Device verification">
          <Card testID="lab-device">
            <AppText variant="bodySm" tone="muted">
              A laptop cannot feel a tick. If you pressed the controls above on a real phone and felt
              them, say so here; nothing in this app promotes a claim to device-verified on its own.
            </AppText>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <ActionButton
                  label="I felt it"
                  icon="touch-app"
                  tone="quiet"
                  onPress={() => interactionRecord.markDeviceVerified(true)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <ActionButton
                  label="Clear"
                  icon="clear"
                  tone="quiet"
                  onPress={() => interactionRecord.markDeviceVerified(false)}
                />
              </View>
            </View>
          </Card>
        </Section>
      </View>
    </Screen>
  );
}
