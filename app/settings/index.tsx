import { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { goBackOr, pushOnce } from '../../services/navigation';
import { HAPTICS_REPAIR_MODE } from '../../services/haptics';
import { useSettingsStore } from '../../store/useSettingsStore';
import { readV3Snapshot } from '../../services/storage/appMigration';
import { createV4Backup, restoreV4Backup } from '../../services/storage/backup';
import { pickJsonFile } from '../../services/import';
import type { StorageV3Snapshot } from '../../services/storage/migrate';
import { schedulerLabel } from '../../data/schedulers';
import { exportJson } from '../../services/export';
import { MaterialIcons } from '../../components/Icon';
import { AppText, RevealItem, Screen, ToggleSwitch } from '../../components';
import {
  PageHeader,
  SettingsChapter as Chapter,
  SettingsHero,
  SettingsLine,
} from '../../components/v3';
import { colors, iconSize } from '../../theme/tokens';
import { v3 } from '../../theme/v3';

const APP_VERSION = Constants.expoConfig?.version;

const formatCount = (value: number) => value.toLocaleString('en-US');

/**
 * Settings — v3 "Nocturne Focus".
 *
 * Configuration only: the page opens with the shared SettingsHero — an eyebrow,
 * the room's name, a status and a three-cell ledger (cards, decks, scheduler).
 * Below it each chapter is one 22px pane of 64px lines, so the settings read as
 * a desk drawer rather than a form. Progress and Statistics live on Profile;
 * Settings never duplicates them.
 *
 * The interaction chapter owns the global haptics preference; the review chapter
 * keeps its sound switch. The switches keep the accessible names the
 * persistence flow relies on.
 */
export default function SettingsScreen() {
  const router = useRouter();

  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.update);
  const settingsWarning = useSettingsStore((s) => s.loadWarning);
  const settingsSaveError = useSettingsStore((s) => s.saveError);
  const [snapshot, setSnapshot] = useState<StorageV3Snapshot | null>(null);
  const [dataNotice, setDataNotice] = useState<string | null>(null);

  // The deck composer is gone, but Settings still reports the migrated shelf's
  // size and exports it. Reading through the migration module keeps the v3
  // keys in one place instead of teaching Settings their repository layout.
  useEffect(() => {
    let active = true;
    readV3Snapshot()
      .then((value) => {
        if (active) setSnapshot(value);
      })
      .catch(() => {
        // The ledger stays at zero; the screen and its settings still work.
      });
    return () => {
      active = false;
    };
  }, []);

  const decks = snapshot?.decks ?? [];
  const cardsByDeck = snapshot?.cardsByDeck ?? {};
  const activeDecks = useMemo(() => decks.filter((deck) => !deck.archivedAt), [decks]);

  const totalCards = useMemo(
    () => activeDecks.reduce((sum, deck) => sum + (cardsByDeck[deck.id]?.length ?? 0), 0),
    [activeDecks, cardsByDeck]
  );

  const presetLabel = useMemo(() => {
    if (activeDecks.length === 0) return undefined;
    const [first] = activeDecks;
    const shared = activeDecks.every((deck) => deck.algorithmPreset === first.algorithmPreset);
    return shared ? schedulerLabel(first.algorithmPreset) : 'Per deck';
  }, [activeDecks]);

  const handleExportAll = async () => {
    try {
      // The v4 root owns the learning state. Hydrate chunked progress before
      // writing the file so the backup is complete rather than a shell.
      const backup = await createV4Backup({ appVersion: APP_VERSION });
      await exportJson('Memora backup', backup);
      setDataNotice('Backup exported.');
    } catch (error) {
      setDataNotice(error instanceof Error ? error.message : 'The backup could not be exported.');
    }
  };

  const handleRestoreBackup = async () => {
    try {
      const raw = await pickJsonFile();
      if (raw === null) return;
      if (
        Platform.OS === 'web' &&
        typeof window !== 'undefined' &&
        !window.confirm('Restore this backup? It will replace the library on this device after preserving the current root.')
      ) {
        return;
      }
      const result = await restoreV4Backup(raw);
      if (result.status === 'restored') {
        setDataNotice('Backup restored. Reloading…');
        if (typeof window !== 'undefined') window.location.reload();
      } else {
        setDataNotice(result.reason);
      }
    } catch (error) {
      setDataNotice(error instanceof Error ? error.message : 'The backup could not be restored.');
    }
  };

  // Settings is a Profile drill-down now: a refreshed page has no history to
  // pop, so Back returns to the hub that owns it rather than Home.
  const header = (
    <PageHeader title="Settings" back onBack={() => goBackOr(router, '/profile')} />
  );

  const ledger = [
    { label: 'Cards', value: formatCount(totalCards) },
    { label: 'Decks', value: formatCount(activeDecks.length) },
    { label: 'Scheduler', value: presetLabel ?? '—' },
  ];

  return (
    <Screen
      scroll
      gutter
      tabClearance
      header={header}
    >
      <View style={{ paddingBottom: 24 }}>
        <View style={{ gap: 28 }}>
          <RevealItem index={0}>
            <SettingsHero
              testID="settings-hero"
              eyebrow="Overview"
              status={{ label: 'On this device' }}
              title="Your study room"
              description="The scheduler, the voices and the archive."
              ledger={ledger}
            />
          </RevealItem>

          <RevealItem index={1}>
            <Chapter label="Study">
              <SettingsLine
                icon="record-voice-over"
                title="Text-to-Speech"
                subtitle="Read cards aloud in two voices"
                value={settings.ttsEnabled ? 'On' : 'Off'}
                onPress={() => pushOnce(router, '/settings/tts')}
                last
              />
            </Chapter>
          </RevealItem>

          <RevealItem index={2}>
            <Chapter label="Interaction">
              <SettingsLine
                icon="vibration"
                tone={colors.warning}
                title="Haptic Feedback"
                subtitle={
                  HAPTICS_REPAIR_MODE
                    ? 'In repair — tactile feedback is temporarily paused.'
                    : 'Tactile feedback for navigation, actions and learning interactions.'
                }
                trailing={
                  <ToggleSwitch
                    value={HAPTICS_REPAIR_MODE ? false : settings.hapticsEnabled !== false}
                    onToggle={(value) => updateSettings({ hapticsEnabled: value })}
                    disabled={HAPTICS_REPAIR_MODE}
                    accessibilityLabel="Haptic feedback"
                  />
                }
                last
              />
            </Chapter>
          </RevealItem>

          <RevealItem index={3}>
            <Chapter label="Review">
              <SettingsLine
                icon="volume-up"
                tone={colors.warning}
                title="Sound effects"
                subtitle="Cues for correct and wrong answers"
                trailing={
                  <ToggleSwitch
                    value={settings.soundEnabled !== false}
                    onToggle={(value) => updateSettings({ soundEnabled: value })}
                    accessibilityLabel="Quiz sound effects"
                  />
                }
                last
              />
            </Chapter>
          </RevealItem>

          <RevealItem index={4}>
            <Chapter label="Data">
              <SettingsLine
                icon="cloud-off"
                title="Offline & install"
                subtitle="Study without a connection"
                value={settings.offlineCacheEnabled ? 'On' : 'Off'}
                onPress={() => pushOnce(router, '/settings/offline')}
              />
              <SettingsLine
                icon="upload"
                title="Export backup"
                subtitle="Complete v4 progress, history and legacy data"
                onPress={handleExportAll}
              />
              <SettingsLine
                icon="download"
                title="Restore backup"
                subtitle="Import a Memora v4 or older v3 JSON backup"
                onPress={handleRestoreBackup}
                last
              />
            </Chapter>
          </RevealItem>

          {settingsWarning || settingsSaveError || dataNotice ? (
            <View
              style={{
                gap: 6,
                paddingHorizontal: 4,
              }}
            >
              {settingsWarning ? (
                <AppText variant="bodySm" tone="warning">
                  {settingsWarning}
                </AppText>
              ) : null}
              {settingsSaveError ? (
                <AppText variant="bodySm" tone="warning">
                  {settingsSaveError}
                </AppText>
              ) : null}
              {dataNotice ? (
                <AppText variant="bodySm" tone="muted">
                  {dataNotice}
                </AppText>
              ) : null}
            </View>
          ) : null}

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingHorizontal: 4,
            }}
          >
            <MaterialIcons name="lock-outline" size={iconSize.sm} color={colors.outline} />
            <AppText variant="caption" tone="tertiary" style={{ flexShrink: 1 }}>
              {APP_VERSION
                ? `Memora ${APP_VERSION} · Backups are plain JSON. Keep a copy somewhere safe.`
                : 'Backups are plain JSON. Keep a copy somewhere safe.'}
            </AppText>
          </View>
        </View>
      </View>
    </Screen>
  );
}
