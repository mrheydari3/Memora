/**
 * The offline storage section of Settings — four facts and one control.
 *
 * Every value here already exists: the card store counts itself (Phase 3), the
 * budget manager measures the room and counts what it reclaimed (Phase 7). This
 * component only reads them, when the screen opens or is focused, and draws them
 * with the same chapter, row and footnote shapes the rest of Settings uses.
 *
 * The control is the only thing that writes, and it writes nothing that cannot be
 * downloaded again: the runtime cache, content packs no current manifest names,
 * and words the open lesson is not teaching from. The app shell, the manifest,
 * the current content pack and every learning record stay. It asks first, in
 * plain words, and needs a second tap.
 *
 * States, all honest: loading (nothing measured yet), measured, fallback (the
 * browser does not estimate, so the declared ceiling is shown and named), zero
 * words, persistent storage refused, and an action that failed — which says so
 * and changes nothing.
 */

'use client';

import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { AppText } from '../AppText';
import { SettingsChapter, SettingsLine } from './SettingsPane';
import { contentRepository } from '../../services/content/repository';
import { contentBudget } from '../../services/content/contentBudget';
import {
  FREE_SPACE_WORDS,
  formatBytes,
  freeSpaceNow,
  readOfflineSummary,
  type OfflineSummary,
} from '../../services/content/offlineSummary';
import { colors } from '../../theme/tokens';

type Load =
  | { status: 'loading' }
  | { status: 'ready'; summary: OfflineSummary }
  | { status: 'failed' };

type Step =
  | { kind: 'confirm' }
  | { kind: 'running' }
  | { kind: 'result'; text: string }
  | null;

export function OfflineStorageSection() {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [step, setStep] = useState<Step>(null);

  const refresh = useCallback(async () => {
    try {
      const summary = await readOfflineSummary({ repository: contentRepository, budget: contentBudget });
      setLoad({ status: 'ready', summary });
    } catch {
      setLoad({ status: 'failed' });
    }
  }, []);

  // Opened or focused, never on a timer: the numbers are as fresh as the visit.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const summary = load.status === 'ready' ? load.summary : null;
  const loading = load.status === 'loading';
  const failed = load.status === 'failed' || summary?.status === 'failed';

  const wordsValue = loading ? '…' : failed ? '—' : `${summary?.cards ?? 0}`;
  const wordsSubtitle = loading
    ? 'Measuring this device…'
    : failed
      ? 'The card store could not be read. Nothing was changed.'
      : summary && summary.cards === 0
        ? 'No words stored yet. They arrive when the app is idle and online.'
        : `${formatBytes(summary?.cardBytes ?? 0)} in the card store on this device`;

  const usedValue = loading ? '…' : failed ? '—' : formatBytes(summary?.room?.usage ?? 0);
  const usedSubtitle = loading
    ? 'Measuring this device…'
    : failed || !summary?.room
      ? 'This browser did not report storage.'
      : summary.measured
        ? `Room left: ${formatBytes(summary.room.free)}`
        : `This browser does not estimate storage. Showing the ${formatBytes(summary.room.quota)} ceiling.`;

  const persistedValue = loading
    ? '…'
    : summary?.persisted === true
      ? 'On'
      : summary?.persisted === false
        ? 'Off'
        : 'Unknown';
  const persistedSubtitle =
    summary?.persisted === true
      ? 'The browser keeps these files until you remove them.'
      : summary?.persisted === false
        ? 'The browser may remove cached files when space is low. Your progress is stored separately.'
        : 'This browser does not say whether it keeps these files.';

  const counters = summary?.counters;
  const reclaimed = summary?.reclaimed === true && counters !== undefined;

  const run = async () => {
    setStep({ kind: 'running' });
    const result = await freeSpaceNow({ budget: contentBudget });
    if (result.status === 'freed') {
      setStep({ kind: 'result', text: `Freed ${formatBytes(result.bytes)}.` });
    } else if (result.status === 'nothing') {
      setStep({ kind: 'result', text: FREE_SPACE_WORDS.nothing });
    } else {
      setStep({ kind: 'result', text: FREE_SPACE_WORDS.failed });
    }
    await refresh();
  };

  return (
    <>
      <SettingsChapter label="Offline storage">
        <SettingsLine
          icon="database"
          title="Words ready offline"
          subtitle={wordsSubtitle}
          value={wordsValue}
          accessibilityLabel={`Words ready offline: ${wordsValue}`}
        />
        <SettingsLine
          icon="gauge"
          title="Space used"
          subtitle={usedSubtitle}
          value={usedValue}
          accessibilityLabel={`Space used: ${usedValue}. ${usedSubtitle}`}
        />
        <SettingsLine
          icon="lock-simple"
          title="Persistent storage"
          subtitle={persistedSubtitle}
          value={persistedValue}
          accessibilityLabel={`Persistent storage: ${persistedValue}. ${persistedSubtitle}`}
        />
        {reclaimed ? (
          <View
            style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 2 }}
            testID="offline-reclaimed"
          >
            <AppText variant="bodySm" tone="muted">
              {`Reclaimed ${formatBytes(counters.bytesReclaimed)} so far: ${counters.sweeps} ${
                counters.sweeps === 1 ? 'sweep' : 'sweeps'
              }, ${counters.cardsEvicted} ${counters.cardsEvicted === 1 ? 'word' : 'words'} and ${
                counters.generationsDropped
              } ${counters.generationsDropped === 1 ? 'content pack' : 'content packs'} removed.`}
            </AppText>
          </View>
        ) : null}
        <SettingsLine
          icon="trash"
          tone={colors.warning}
          title={FREE_SPACE_WORDS.title}
          subtitle={FREE_SPACE_WORDS.subtitle}
          onPress={() => setStep({ kind: 'confirm' })}
          last
        />
      </SettingsChapter>

      {step ? (
        <View style={{ marginTop: 28 }}>
          <SettingsChapter
            label={step.kind === 'result' ? 'Result' : step.kind === 'running' ? 'Working' : 'Free space now'}
          >
            {step.kind === 'confirm' ? (
              <>
                <View style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
                  <AppText variant="bodySm" tone="muted">
                    {FREE_SPACE_WORDS.confirmBody}
                  </AppText>
                </View>
                <SettingsLine
                  icon="trash"
                  tone={colors.warning}
                  title={FREE_SPACE_WORDS.confirmAction}
                  subtitle="Nothing is removed until you confirm"
                  onPress={() => void run()}
                />
                <SettingsLine
                  icon="x"
                  title={FREE_SPACE_WORDS.cancelAction}
                  subtitle="Nothing is changed"
                  onPress={() => setStep(null)}
                  last
                />
              </>
            ) : null}

            {step.kind === 'running' ? (
              <View style={{ paddingHorizontal: 16, paddingVertical: 14 }} testID="offline-free-running">
                <AppText variant="bodySm" tone="muted">
                  Removing cached files…
                </AppText>
              </View>
            ) : null}

            {step.kind === 'result' ? (
              <>
                <View style={{ paddingHorizontal: 16, paddingVertical: 14 }} testID="offline-free-result">
                  <AppText variant="bodySm">{step.text}</AppText>
                </View>
                <SettingsLine
                  icon="check"
                  title="Done"
                  subtitle="Back to settings"
                  onPress={() => setStep(null)}
                  last
                />
              </>
            ) : null}
          </SettingsChapter>
        </View>
      ) : null}
    </>
  );
}
