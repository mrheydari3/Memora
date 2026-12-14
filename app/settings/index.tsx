import { hasEngine7State } from '../../services/memory/model/record';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { goBackOr, pushOnce } from '../../services/navigation';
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
import { currentLearningStorage, learningBackend } from '../../services/storage/backend';
import { readLatestLearningState } from '../../services/storage/learning';
import type { AppState } from '../../services/engines/types';
import { isNewLibrary } from '../../services/memory/model/live';
import {
  readBackupExportedAt,
  readRestoreReceipt,
  receiptLines,
  restoreReceiptQuery,
  type RestoreReceipt,
} from '../../services/settings/restoreReceipt';
import { pickJsonFile } from '../../services/import';
import { exportJson } from '../../services/export';
import { Icon } from '../../components/Icon';
import { AppText, RevealItem, Screen, ToggleSwitch } from '../../components';
import {
  PageHeader,
  SettingsChapter as Chapter,
  SettingsHero,
  SettingsLine,
} from '../../components/v3';
import { colors, iconSize } from '../../theme/tokens';
import { v3 } from '../../theme/v3';

/**
 * The offline storage section is loaded when Settings opens, not with the entry
 * chunk: it reads the budget report and the card store, and a learner who never
 * opens Settings never pays for it.
 */
const OfflineStorageSection = lazy(() =>
  import('../../components/v3/OfflineStorageSection').then((module) => ({
    default: module.OfflineStorageSection,
  }))
);

const APP_VERSION = Constants.expoConfig?.version;

const formatCount = (value: number) => value.toLocaleString('en-US');

/**
 * What the switch is doing, in the same words on the screen and in the result.
 * A step that takes seconds on a full library must say which step it is, so a
 * tap never looks like nothing happened.
 */
const ENGINE_PHASE_TEXT: Record<'reading' | 'replaying' | 'writing' | 'verifying', string> = {
  reading: 'Checking your library…',
  replaying: 'Rebuilding each word from its answers…',
  writing: 'Writing the new schedule…',
  verifying: 'Verifying the result…',
};

/**
 * How many words carry FSRS-7 state, read from the store.
 *
 * The same test `engineStateCounts` uses in the storage layer: a record is on the
 * new scheduler only when it has the new model's fields, never because the store
 * has a marker. A marker with legacy records is the split this screen exists to
 * prevent, so it is counted, not assumed.
 */
function countEngines(state: AppState): { words: number; withState: number; legacy: number } {
  const words = Object.keys(state.memory).length;
  let withState = 0;
  for (const record of Object.values(state.memory)) {
    if (hasEngine7State(record)) withState += 1;
  }
  return { words, withState, legacy: words - withState };
}
const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/**
 * One notice line: a glyph and its sentence.
 *
 * Settings reports three kinds of status here — a settings file that could not
 * be read, a write that failed, and the result of a backup or restore. The glyph
 * names the kind, and the sentence remains the only signal that is read aloud:
 * the icon is hidden from assistive tech, so nothing in this line depends on it.
 */
function NoticeLine({
  icon,
  tone,
  text,
  muted = false,
}: {
  icon: React.ComponentProps<typeof Icon>['name'];
  tone: string;
  text: string;
  muted?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
      <View
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ paddingTop: 1 }}
      >
        <Icon name={icon} size={iconSize.sm} color={tone} />
      </View>
      <AppText variant="bodySm" tone={muted ? 'muted' : 'warning'} style={{ flexShrink: 1 }}>
        {text}
      </AppText>
    </View>
  );
}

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
  // A3: the receipt the reloaded page was opened with. It is read once from the
  // URL, so a restore that worked still says so after its own reload.
  const [receipt, setReceipt] = useState<RestoreReceipt | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setReceipt(readRestoreReceipt(window.location.search));
  }, []);

  const dismissReceipt = () => {
    setReceipt(null);
    if (typeof window === 'undefined') return;
    const next = new URL(window.location.href);
    for (const key of ['restored', 'words', 'reviews', 'at']) next.searchParams.delete(key);
    window.history.replaceState(
      window.history.state,
      '',
      `${next.pathname}${next.search}${next.hash}`
    );
  };
  const [snapshot, setSnapshot] = useState<RecoveryInfo | null>(null);
  const [dataBusy, setDataBusy] = useState(false);
  const [pending, setPending] = useState<
    | { kind: 'restore'; raw: string; summary: BackupSummary }
    | { kind: 'recover'; info: RecoveryInfo }
    | null
  >(null);
  /**
   * The scheduler switch: a confirmation, the run itself and the result. It is
   * one visible action that either switches every word or changes nothing, so
   * there is no state in which the library is half switched.
   */
  const [engineStep, setEngineStep] = useState<
    | { kind: 'confirm-switch' }
    | { kind: 'confirm-return' }
    | { kind: 'running'; phase: 'reading' | 'replaying' | 'writing' | 'verifying' }
    | { kind: 'result'; ok: boolean; title: string; lines: string[] }
    | null
  >(null);
  const [engineBusy, setEngineBusy] = useState(false);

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
        if (typeof window !== 'undefined') {
          // The receipt survives the reload because it travels in the URL the
          // page is reloaded onto: the backup's own counts and date, printed on
          // the other side of the swap. No storage key, no format change.
          const signals =
            pending.kind === 'restore'
              ? { source: 'backup' as const, at: readBackupExportedAt(pending.raw) }
              : { source: 'snapshot' as const, at: null };
          const applied = pending.kind === 'restore' ? pending.summary : null;
          const receipt: RestoreReceipt = {
            source: signals.source,
            words:
              applied?.words ?? Object.keys(result.root.learning.memory ?? {}).length,
            reviews:
              applied?.reviews ??
              (Array.isArray((result.root.learning.reviews ?? []))
                ? (result.root.learning.reviews ?? []).length
                : 0),
            at: signals.at ?? result.root.migratedAt ?? null,
          };
          const next = new URL(window.location.href);
          next.search = `?${restoreReceiptQuery(receipt)}`;
          window.location.replace(next.toString());
          return;
        }
        setDataNotice(
          pending.kind === 'restore'
            ? 'Backup restored.'
            : 'Previous progress recovered.'
        );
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

  const engineCounts = useMemo(() => countEngines(learning), [learning]);

  const switchScheduler = async () => {
    if (engineBusy) return;
    setEngineBusy(true);
    setEngineStep({ kind: 'running', phase: 'reading' });
    try {
      // Loaded on demand: the scheduler and its migration are tens of kilobytes
      // of weights and planning code that Settings does not need until someone
      // actually switches, and the entry bundle is measured every phase.
      const { bootEngine } = await import('../../services/memory/model/bootstrap');
      const { activateStoredEngineAllOrNothing } = await import(
        '../../services/storage/engineActivation'
      );
      const boot = await bootEngine();
      if (!boot.ok) {
        setEngineStep({
          kind: 'result',
          ok: false,
          title: 'The new scheduler did not load',
          lines: [
            boot.error.message,
            'Nothing was changed. Your current scheduler keeps working.',
          ],
        });
        return;
      }
      const outcome = await activateStoredEngineAllOrNothing({
        storage: currentLearningStorage(),
        engine: boot.engine,
        onPhase: (phase) => setEngineStep({ kind: 'running', phase }),
      });
      await useLearningStore.getState().adoptExternal();
      const latest = await readLatestLearningState();
      const after = latest ? countEngines(latest.state) : engineCounts;
      const words = latest ? Object.keys(latest.state.memory).length : after.words;

      if (outcome.status === 'activated' || outcome.status === 'already-active') {
        setEngineStep({
          kind: 'result',
          ok: true,
          title: 'Switched',
          lines: [
            `${formatCount(outcome.wordsWithEngineState)} of ${formatCount(words)} words now use the new scheduler.`,
            outcome.legacyWords === 0
              ? 'No word stayed on the old record.'
              : `${formatCount(outcome.legacyWords)} words stayed on the old record and keep their old schedule.`,
            outcome.status === 'activated'
              ? `Due dates moved: ${formatCount(outcome.movedDueDates)}. Review history and counters are unchanged.`
              : 'This library was already on the new scheduler; nothing was rewritten.',
          ],
        });
        return;
      }
      if (outcome.status === 'refused') {
        setEngineStep({
          kind: 'result',
          ok: false,
          title: 'Not switched',
          lines: [outcome.message, 'Nothing was changed. Your current scheduler keeps working.'],
        });
        return;
      }
      if (outcome.status === 'rolled-back') {
        setEngineStep({
          kind: 'result',
          ok: false,
          title: 'Not switched',
          lines: [
            outcome.message,
            outcome.restored
              ? 'Your current scheduler keeps working on the library exactly as it was.'
              : 'Open “Recover previous progress” below to put the library back.',
          ],
        });
        return;
      }
      setEngineStep({
        kind: 'result',
        ok: false,
        title: 'Not switched',
        lines: [
          outcome.status === 'conflict' || outcome.status === 'failed' ? outcome.reason : 'The switch was stopped.',
          'Nothing was changed. Your current scheduler keeps working.',
        ],
      });
    } catch (error) {
      setEngineStep({
        kind: 'result',
        ok: false,
        title: 'Not switched',
        lines: [
          error instanceof Error ? error.message : 'The switch could not run.',
          'Nothing was changed. Your current scheduler keeps working.',
        ],
      });
    } finally {
      setEngineBusy(false);
      await refreshSnapshot();
    }
  };

  const returnScheduler = async () => {
    if (engineBusy) return;
    setEngineBusy(true);
    try {
      const { deactivateStoredEngine } = await import('../../services/storage/engineActivation');
      const outcome = await deactivateStoredEngine({ storage: currentLearningStorage() });
      await useLearningStore.getState().adoptExternal();
      if (outcome.status === 'deactivated' || outcome.status === 'partially-undone') {
        setEngineStep({
          kind: 'result',
          ok: true,
          title: 'Back on the previous scheduler',
          lines: [
            'Memora restored the copy it saved just before the switch. Words, lessons, reviews and due dates are as they were then.',
            outcome.discardedAnswers === 0
              ? 'No answers were given after the switch, so nothing was lost.'
              : `${formatCount(outcome.discardedAnswers)} answers given after the switch were not in that copy and are no longer counted.`,
            ...(outcome.status === 'partially-undone'
              ? [`${formatCount(outcome.wordsStillOnNewEngine)} words could not be put back and still use the new scheduler.`]
              : []),
          ],
        });
        return;
      }
      setEngineStep({
        kind: 'result',
        ok: false,
        title: 'Not changed',
        lines: [
          outcome.status === 'no-snapshot' || outcome.status === 'failed'
            ? outcome.reason
            : 'This library is already on the previous scheduler.',
          'Nothing was changed.',
        ],
      });
    } catch (error) {
      setEngineStep({
        kind: 'result',
        ok: false,
        title: 'Not changed',
        lines: [
          error instanceof Error ? error.message : 'The change could not run.',
          'Nothing was changed.',
        ],
      });
    } finally {
      setEngineBusy(false);
      await refreshSnapshot();
    }
  };

  const confirmText =
    pending === null
      ? ''
      : pending.kind === 'restore'
        ? `This backup holds ${formatCount(pending.summary.words)} words and ${formatCount(
            (pending.summary.reviews ?? [])
          )} reviews. Your current progress is saved first as a recovery snapshot, so you can put it back from this screen.${
            snapshot ? ` The snapshot from ${formatWhen(snapshot.takenAt)} is replaced.` : ''
          }`
        : `Return to ${formatWhen(
            pending.info.takenAt
          )} · ${formatCount(pending.info.words)} words and ${formatCount(
            (pending.info.reviews ?? [])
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
    { label: 'Words started', value: formatCount(view.introduced) },
    { label: 'Lessons done', value: formatCount(lessonsCompleted) },
    { label: 'Ready to review', value: formatCount(view.due) },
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
                icon="user-sound"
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
                icon="vibrate"
                tone={colors.warning}
                title="Haptic Feedback"
                subtitle="Tactile feedback for navigation, actions and learning interactions."
                trailing={
                  <ToggleSwitch
                    // The stored preference is the only switch. There is no
                    // service-level lock any more: one policy answers, and it
                    // reads this value at the moment of each interaction.
                    intent="preference.change"
                    value={settings.hapticsEnabled !== false}
                    onToggle={(value) => updateSettings({ hapticsEnabled: value })}
                    accessibilityLabel="Haptic feedback"
                  />
                }
              />
              <SettingsLine
                icon="person-arms-spread"
                title="Reduce motion"
                subtitle={
                  settings.motionPreference === 'reduced'
                    ? 'On — screens and the tab bar stop moving; haptics and colour are unchanged.'
                    : 'Off — follows your device setting, which always wins.'
                }
                value={settings.motionPreference === 'reduced' ? 'On' : 'System'}
                trailing={
                  <ToggleSwitch
                    intent="preference.change"
                    value={settings.motionPreference === 'reduced'}
                    onToggle={(value) =>
                      updateSettings({ motionPreference: value ? 'reduced' : 'system' })
                    }
                    accessibilityLabel="Reduce motion"
                  />
                }
                last
              />
            </Chapter>
          </RevealItem>

          <RevealItem index={3}>
            <Chapter label="Review">
              <SettingsLine
                icon="speaker-high"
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
            <Chapter label="Memory engine">
              {/*
                The running state and the outcome sit at the top of this chapter,
                where the switch was tapped. The detailed chapters below are still
                there; this is the line a learner sees without scrolling.
              */}
              {/* Progress belongs where the tap happened. A finished result is
                  printed once, in the result chapter below — not here as well. */}
              {engineStep?.kind === 'running' ? (
                <View
                  style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 4 }}
                  testID="engine-status"
                >
                  <AppText variant="bodySm">Switching the scheduler</AppText>
                  <AppText variant="bodySm" tone="muted">
                    {ENGINE_PHASE_TEXT[engineStep.phase]}
                  </AppText>
                  <AppText variant="bodySm" tone="muted">
                    {`${formatCount(engineCounts.words)} words. Leave this screen open until it finishes.`}
                  </AppText>
                </View>
              ) : null}
              {/* The app runs FSRS-7 by default, so the chapter reports the state
                  it is in rather than offering the opt-in it used to be. */}
              {learning.engine?.id === 'FSRS-7' || isNewLibrary(learning) ? (
                <SettingsLine
                  icon="brain"
                  title="New scheduler"
                  subtitle={
                    isNewLibrary(learning)
                      ? 'FSRS-7 · starts every new word on it'
                      : `FSRS-7 · ${formatCount(engineCounts.withState)} of ${formatCount(
                          engineCounts.words
                        )} words use it${engineCounts.legacy > 0 ? `; ${formatCount(engineCounts.legacy)} keep their old schedule` : ''}`
                  }
                  value={engineCounts.legacy === 0 ? 'On' : 'Partly'}
                  last={isNewLibrary(learning)}
                />
              ) : null}
              {learning.engine?.id === 'FSRS-7' ? (
                <SettingsLine
                  icon="arrow-u-up-left"
                  title="Return to the previous scheduler"
                  subtitle="Restores the copy saved before the switch; answers given after it are not in that copy"
                  onPress={() => setEngineStep({ kind: 'confirm-return' })}
                  last
                />
              ) : isNewLibrary(learning) ? null : (
                <SettingsLine
                  icon="sparkle"
                  title="Switch to the new scheduler"
                  subtitle={
                    learning.engineOptOut
                      ? 'You chose the previous scheduler on this device; launch keeps that choice until you switch back'
                      : 'Rebuild every word from the answers on this device; your words, reviews and due dates stay the same'
                  }
                  onPress={() => setEngineStep({ kind: 'confirm-switch' })}
                  last
                />
              )}
            </Chapter>
          </RevealItem>

          {engineStep ? (
            <RevealItem index={5}>
              <Chapter
                label={
                  engineStep.kind === 'confirm-switch'
                    ? 'Switch the scheduler'
                    : engineStep.kind === 'confirm-return'
                      ? 'Return to the previous scheduler'
                      : engineStep.kind === 'running'
                        ? 'Switching'
                        : engineStep.ok
                          ? 'Result'
                          : 'Result'
                }
              >
                {engineStep.kind === 'confirm-switch' ? (
                  <>
                    <View style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 8 }}>
                      <AppText variant="bodySm" tone="muted">
                        Memora rebuilds how it remembers each word from the answers already on this
                        device. Your words, lessons, reviews, counters and due dates stay exactly as
                        they are; only the scheduler's model of each word is replaced.
                      </AppText>
                      <AppText variant="bodySm" tone="muted">
                        It runs once for all {formatCount(engineCounts.words)} words, or not at all.
                        Your library as it is now is copied first, so this screen can put it back.
                      </AppText>
                    </View>
                    <SettingsLine
                      icon="sparkle"
                      title={`Switch all ${formatCount(engineCounts.words)} words`}
                      subtitle={engineBusy ? 'Working…' : 'Nothing is changed until you confirm'}
                      onPress={() => void switchScheduler()}
                    />
                    <SettingsLine
                      icon="x"
                      title="Not now"
                      subtitle="Keep the current scheduler"
                      onPress={() => setEngineStep(null)}
                      last
                    />
                  </>
                ) : null}

                {engineStep.kind === 'confirm-return' ? (
                  <>
                    <View style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 8 }}>
                      <AppText variant="bodySm" tone="muted">
                        Memora restores the copy it saved just before the switch. That copy is the
                        only way back: everything up to that moment returns exactly, but answers
                        given after the switch are not in it and are no longer counted.
                      </AppText>
                    </View>
                    <SettingsLine
                      icon="arrow-u-up-left"
                      tone={colors.warning}
                      title="Go back and drop what came after"
                      subtitle={engineBusy ? 'Working…' : 'Nothing is changed until you confirm'}
                      onPress={() => void returnScheduler()}
                    />
                    <SettingsLine
                      icon="x"
                      title="Stay on the new scheduler"
                      subtitle="Nothing is changed"
                      onPress={() => setEngineStep(null)}
                      last
                    />
                  </>
                ) : null}

                {engineStep.kind === 'running' ? (
                  <View style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 6 }} testID="engine-running">
                    <AppText variant="bodySm" tone="muted">
                      {ENGINE_PHASE_TEXT[engineStep.phase]}
                    </AppText>
                    <AppText variant="bodySm" tone="muted">
                      {formatCount(engineCounts.words)} words. Leave this screen open until it finishes.
                    </AppText>
                  </View>
                ) : null}

                {engineStep.kind === 'result' ? (
                  <>
                    <View style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 8 }} testID="engine-result">
                      <AppText variant="bodySm">{engineStep.title}</AppText>
                      {engineStep.lines.map((line) => (
                        <AppText key={line} variant="bodySm" tone="muted">
                          {line}
                        </AppText>
                      ))}
                    </View>
                    <SettingsLine
                      icon="check"
                      title="Done"
                      subtitle="Back to settings"
                      onPress={() => setEngineStep(null)}
                      last
                    />
                  </>
                ) : null}
              </Chapter>
            </RevealItem>
          ) : null}

          {__DEV__ ? (
            <RevealItem index={7}>
              <Chapter label="Developer · storage">
                <View style={{ paddingHorizontal: 16, paddingVertical: 14 }} testID="engine-diagnostics">
                  <AppText variant="bodySm" tone="muted">
                    {`Store: ${learningBackend().kind}` +
                      ` · chunks in IndexedDB: ${formatCount(learningBackend().bulkKeys)}` +
                      ` · persistent: ${learningBackend().persisted ? 'yes' : 'no'}` +
                      ` · free: ${learningBackend().quotaBytes === null ? 'unknown' : `${Math.round((learningBackend().quotaBytes ?? 0) / (1024 * 1024))} MB`}` +
                      ` · scheduler: ${learning.engine?.id ?? 'FSRS-6'}` +
                      ` · words on it: ${formatCount(engineCounts.withState)}/${formatCount(engineCounts.words)}`}
                  </AppText>
                </View>
              </Chapter>
            </RevealItem>
          ) : null}

          <RevealItem index={5}>
            <Chapter label="Data">
              <SettingsLine
                icon="wifi-slash"
                title="Offline & install"
                subtitle={offlineSubtitle}
                value={offlineValue}
                onPress={() => pushOnce(router, '/settings/offline')}
              />
              <SettingsLine
                icon="upload-simple"
                title="Export backup"
                subtitle="Complete v4 progress, history and legacy data"
                onPress={handleExportAll}
              />
              {snapshot ? (
                <SettingsLine
                  icon="clock-counter-clockwise"
                  title="Recover previous progress"
                  subtitle={`Snapshot from ${formatWhen(snapshot.takenAt)} · ${formatCount(
                    snapshot.words
                  )} words`}
                  onPress={() => setPending({ kind: 'recover', info: snapshot })}
                />
              ) : null}
              <SettingsLine
                icon="download-simple"
                title="Restore backup"
                subtitle="Import a Memora v4 or older v3 JSON backup"
                onPress={handlePickBackup}
                last
              />
            </Chapter>
          </RevealItem>

          <RevealItem index={6}>
            <Suspense fallback={null}>
              <OfflineStorageSection />
            </Suspense>
          </RevealItem>

          {pending ? (
            <RevealItem index={6}>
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
                  icon="x"
                  title="Keep my current progress"
                  subtitle="Nothing is changed"
                  onPress={() => setPending(null)}
                  last
                />
              </Chapter>
            </RevealItem>
          ) : null}

          {receipt ? (
            <RevealItem>
              <View accessibilityRole="alert" style={{ gap: 8 }}>
                <Chapter
                  label={receipt.source === 'backup' ? 'Backup restored' : 'Progress recovered'}
                >
                  <View style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 4 }}>
                    <AppText variant="body" testID="restore-receipt-counts">
                      {receiptLines(receipt).counts}
                    </AppText>
                    {receiptLines(receipt).date ? (
                      <AppText variant="bodySm" tone="muted" testID="restore-receipt-date">
                        {receiptLines(receipt).date}
                      </AppText>
                    ) : null}
                  </View>
                  <SettingsLine
                    icon="x"
                    title="Dismiss"
                    subtitle="This note leaves the page"
                    onPress={dismissReceipt}
                    last
                  />
                </Chapter>
              </View>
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
                <NoticeLine icon="warning" tone={colors.warning} text={settingsWarning} />
              ) : null}
              {settingsSaveError ? (
                <NoticeLine icon="warning-circle" tone={colors.warning} text={settingsSaveError} />
              ) : null}
              {dataNotice ? (
                <NoticeLine icon="info" tone={colors.outline} text={dataNotice} muted />
              ) : null}
            </View>
          ) : null}

          {/* 4.4.1 removed the lock footer. The version is in the app manifest,
              and the backup rows above already say what a backup is. */}
        </View>
      </View>
    </Screen>
  );
}
