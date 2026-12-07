import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { goBackOr, pushOnce } from '../../services/navigation';
import { HAPTICS_REPAIR_MODE } from '../../services/haptics';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useOfflineStore } from '../../store/useOfflineStore';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { overview } from '../../services/engines/stats';
import {
  createV4Backup,
  inspectV4Backup,
  restoreV4Backup,
  type BackupSummary,
} from '../../services/storage/backup';
import {
  readRecoveryInfo,
  recoverSnapshot,
  type RecoveryInfo,
} from '../../services/storage/recovery';
import { pickJsonFile } from '../../services/import';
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
const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/**
 * Settings — v3 "Nocturne Focus".
 *
 * Configuration only: the page opens with the shared SettingsHero — an eyebrow,
 * the room's name, a status and a three-cell ledger read from the v4 course.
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
  const offlinePhase = useOfflineStore((s) => s.phase);
  const settingsWarning = useSettingsStore((s) => s.loadWarning);
  const settingsSaveError = useSettingsStore((s) => s.saveError);
  const learning = useLearningStore((store) => store.state);
  const learningLoaded = useLearningStore((store) => store.loaded);
  const loadLearning = useLearningStore((store) => store.load);
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const [dataNotice, setDataNotice] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<RecoveryInfo | null>(null);
  const [dataBusy, setDataBusy] = useState(false);
  const [pending, setPending] = useState<
    | { kind: 'restore'; raw: string; summary: BackupSummary }
    | { kind: 'recover'; info: RecoveryInfo }
    | null
  >(null);

  const refreshSnapshot = async () => {
    try {
      setSnapshot(await readRecoveryInfo());
    } catch {
      setSnapshot(null);
    }
  };

  // The recovery row exists only when there is something to recover.
  useEffect(() => {
    void refreshSnapshot();
  }, []);

  // Settings can be the first route after a refresh; hydrate the v4 state so
  // the ledger describes the current course, never the migrated v3 shelf.
  useEffect(() => {
    if (!learningLoaded) void loadLearning();
  }, [learningLoaded, loadLearning]);

  const view = useMemo(() => overview(learning, now), [learning, now]);
  const lessonsCompleted = useMemo(
    () => view.levels.reduce((sum, level) => sum + level.completedLessons, 0),
    [view.levels]
  );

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

  // Picking never applies anything: it validates the file and opens the
  // confirmation. The storage layer owns the snapshot; Settings only asks.
  const handlePickBackup = async () => {
    try {
      const picked = await pickJsonFile();
      if (picked.status === 'cancelled') return;
      if (picked.status === 'too-large') {
        setPending(null);
        const mb = (bytes: number) => `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
        setDataNotice(
          `That file is ${mb(picked.bytes)}. The largest backup Memora accepts is ${mb(picked.limit)}.`
        );
        return;
      }
      const summary = inspectV4Backup(picked.text);
      setDataNotice(null);
      setPending({ kind: 'restore', raw: picked.text, summary });
    } catch (error) {
      setPending(null);
      setDataNotice(
        error instanceof Error ? error.message : 'That file is not a backup Memora can restore.'
      );
    }
  };

  const applyPending = async () => {
    if (!pending || dataBusy) return;
    setDataBusy(true);
    try {
      const result =
        pending.kind === 'restore' ? await restoreV4Backup(pending.raw) : await recoverSnapshot();
      if (result.status === 'restored') {
        setPending(null);
        setDataNotice(
          pending.kind === 'restore'
            ? 'Backup restored. Reloading…'
            : 'Previous progress recovered. Reloading…'
        );
        if (typeof window !== 'undefined') {
          window.location.reload();
          return;
        }
        // Native has no reload: rehydrate the store so it never keeps the
        // pre-restore state and tries to save it back over the new root.
        await loadLearning();
        await refreshSnapshot();
        return;
      }
      setDataNotice(
        result.status === 'none'
          ? 'There is no recovery snapshot on this device.'
          : result.reason
      );
      await refreshSnapshot();
    } catch (error) {
      setDataNotice(
        error instanceof Error ? error.message : 'Nothing was changed on this device.'
      );
    } finally {
      setDataBusy(false);
    }
  };

  const confirmText =
    pending === null
      ? ''
      : pending.kind === 'restore'
        ? `This backup holds ${formatCount(pending.summary.words)} words and ${formatCount(
            pending.summary.reviews
          )} reviews. Your current progress is saved first as a recovery snapshot, so you can put it back from this screen.${
            snapshot ? ` The snapshot from ${formatWhen(snapshot.takenAt)} is replaced.` : ''
          }`
        : `Return to ${formatWhen(
            pending.info.takenAt
          )} · ${formatCount(pending.info.words)} words and ${formatCount(
            pending.info.reviews
          )} reviews. Lessons and reviews made since then are replaced.`;

  // Settings is a Profile drill-down now: a refreshed page has no history to
  // pop, so Back returns to the hub that owns it rather than Home.
  const header = (
    <PageHeader title="Settings" back onBack={() => goBackOr(router, '/profile')} />
  );

  const offlineValue =
    offlinePhase === 'ready'
      ? 'Cached'
      : offlinePhase === 'failed'
        ? 'Failed'
        : offlinePhase === 'checking'
          ? 'Checking'
          : offlinePhase === 'preview'
            ? 'Preview'
            : offlinePhase === 'unsupported'
              ? 'Unavailable'
              : settings.offlineCacheEnabled
                ? 'On'
                : 'Off';
  const offlineSubtitle =
    offlinePhase === 'ready'
      ? 'App shell and recent pages are cached'
      : offlinePhase === 'failed'
        ? 'The offline cache needs attention'
        : 'App shell and recent pages, when available';

  const ledger = [
    { label: 'Words', value: formatCount(view.introduced) },
    { label: 'Lessons', value: formatCount(lessonsCompleted) },
    { label: 'Due', value: formatCount(view.due) },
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
              description="The course, the voices and the archive."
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
                    ? 'In repair — feedback is paused; your preference is kept.'
                    : 'Tactile feedback for navigation, actions and learning interactions.'
                }
                trailing={
                  <ToggleSwitch
                    // The stored preference, never a service flag. Repair mode
                    // suppresses dispatch; it must not take the control away,
                    // or a build that ships with the flag on leaves the switch
                    // permanently off and untappable, with no way for the
                    // learner to turn the feature on.
                    value={settings.hapticsEnabled !== false}
                    onToggle={(value) => updateSettings({ hapticsEnabled: value })}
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
                    value={settings.soundEnabled === true}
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
                subtitle={offlineSubtitle}
                value={offlineValue}
                onPress={() => pushOnce(router, '/settings/offline')}
              />
              <SettingsLine
                icon="upload"
                title="Export backup"
                subtitle="Complete v4 progress, history and legacy data"
                onPress={handleExportAll}
              />
              {snapshot ? (
                <SettingsLine
                  icon="history"
                  title="Recover previous progress"
                  subtitle={`Snapshot from ${formatWhen(snapshot.takenAt)} · ${formatCount(
                    snapshot.words
                  )} words`}
                  onPress={() => setPending({ kind: 'recover', info: snapshot })}
                />
              ) : null}
              <SettingsLine
                icon="download"
                title="Restore backup"
                subtitle="Import a Memora v4 or older v3 JSON backup"
                onPress={handlePickBackup}
                last
              />
            </Chapter>
          </RevealItem>

          {pending ? (
            <RevealItem index={5}>
              <Chapter
                label={pending.kind === 'restore' ? 'Confirm restore' : 'Confirm recovery'}
              >
                <View style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
                  <AppText variant="bodySm" tone="muted">
                    {confirmText}
                  </AppText>
                </View>
                <SettingsLine
                  icon="warning"
                  tone={colors.warning}
                  title={
                    pending.kind === 'restore'
                      ? 'Replace my progress with this backup'
                      : 'Go back to this snapshot'
                  }
                  subtitle={dataBusy ? 'Working…' : 'Nothing is applied until you confirm'}
                  onPress={applyPending}
                />
                <SettingsLine
                  icon="close"
                  title="Keep my current progress"
                  subtitle="Nothing is changed"
                  onPress={() => setPending(null)}
                  last
                />
              </Chapter>
            </RevealItem>
          ) : null}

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
