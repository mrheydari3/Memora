import { useEffect } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { pushOnce, goBackOr } from '../services/navigation';
import { findEntry } from '../services/content/vocabulary';
import { count, durationLabel, percent } from '../services/engines/format';
import { PRACTICE_LABELS } from '../services/engines/exercises';
import { nextLessonId, sessionScopeLabel } from '../services/engines/session';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  Pane,
  Row,
  SectionTitle,
  SkeletonBlock,
  SkeletonGroup,
  SkeletonText,
  StatStrip,
  Tag,
  V4Screen,
  useWide,
  spacing,
  useSectionGap,
} from '../components/v4';
import { useResponsive } from '../hooks/useResponsive';
import { typePx } from '../theme/tokens';
import { deliverInteraction } from '../services/interaction-runtime';

export default function ResultsScreen() {
  const router = useRouter();
  const sectionGap = useSectionGap(18);
  const { mobile } = useResponsive();
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const result = state.lastResult;
  const startPractice = useLearningStore((store) => store.startPractice);
  const startLesson = useLearningStore((store) => store.startLesson);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  // A finished session is a real outcome, so it may claim one. It is delivered
  // once per mounted result and never deduped: reaching Results twice in a day
  // means two sessions ended, and both were real.
  useEffect(() => {
    if (!result) return;
    deliverInteraction({
      intent: 'outcome.success',
      target: 'results',
      modality: 'outcome',
      outcome: 'success',
      dedupe: false,
    });
  }, [result]);

  if (!loaded) {
    return (
      <V4Screen title="Results" back maxWidth={760}>
        <ResultsSkeleton />
      </V4Screen>
    );
  }

  if (!result) {
    return (
      <V4Screen title="Results" back maxWidth={760}>
        <EmptyPanel
          icon="clipboard-text"
          title="No result to show"
          body="Finish a lesson, review or practice session and its summary appears here."
          action={{ label: 'Go to Today', onPress: () => pushOnce(router, '/home') }}
        />
      </V4Screen>
    );
  }

  const percentCorrect = result.total > 0 ? result.correct / result.total : 0;
  const kindLabel =
    result.kind === 'lesson' ? 'Lesson complete' : result.kind === 'review' ? 'Review complete' : 'Practice complete';
  const nextId = nextLessonId(state);
  const wrong = result.words.filter((word) => !word.correct);

  return (
    <V4Screen title="Results" back maxWidth={760}>
      <View style={{ paddingTop: 8, gap: sectionGap }}>
        <Pane tone="scene" style={{ gap: 14 }}>
          {/* On a phone the percentage is in the strip below, so the chip that
              repeated it in the corner was the same number in a second voice.
              The wide layout keeps the chip it shipped with. */}
          {mobile ? (
            <Eyebrow>{kindLabel}</Eyebrow>
          ) : (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Eyebrow>{kindLabel}</Eyebrow>
              <Tag
                tone={percentCorrect >= 0.8 ? 'success' : percentCorrect >= 0.5 ? 'warning' : 'error'}
              >
                {percent(percentCorrect)}
              </Tag>
            </View>
          )}
          <AppText variant="headline" headingLevel={2}>
            {result.label}
          </AppText>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <AppText variant="display" style={typePx('metric')}>
              {result.correct}
            </AppText>
            <AppText variant="title" tone="muted" style={{ paddingBottom: 8 }}>
              of {result.total}
            </AppText>
          </View>
          <StatStrip
            items={[
              { value: percent(percentCorrect), label: 'Accuracy' },
              { value: durationLabel(result.durationMs), label: 'Time' },
              { value: count(result.newWords), label: 'New words' },
              { value: count(wrong.length), label: 'To revisit' },
            ]}
          />
          <AppText variant="bodySm" tone="muted">
            {result.kind === 'lesson'
              ? `${count(result.newWords)} words introduced. A lesson counts a word when recall is answered, not when it is displayed.`
              : result.kind === 'review'
                ? `${count(result.correct)} of ${count(result.total)} reviews recorded. Your ratings set when each word comes back.`
                : 'Practice is recorded in your activity but never changes the review schedule.'}
          </AppText>
        </Pane>

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button label="Back to Today" onPress={() => router.replace('/home')} />
          {result.kind === 'lesson' && nextId ? (
            <Button
              label="Next lesson"
              variant="secondary"
              /*
               * The button starts the run it names (B20). The lesson page is
               * still reachable from Learn, so a button labelled like the Today
               * action never opens a page that asks the same question again.
               */
              onPress={() => {
                if (startLesson(nextId)) pushOnce(router, '/session');
                else pushOnce(router, `/lesson/${nextId}`);
              }}
            />
          ) : null}
          {result.kind === 'practice' && result.mode ? (
            <Button
              label="Practise again"
              variant="secondary"
              onPress={() => {
                if (startPractice(result.mode!, state.prefs.level)) pushOnce(router, '/session');
              }}
            />
          ) : result.kind !== 'lesson' ? (
            <Button
              label="Practise weak words"
              variant="secondary"
              onPress={() => {
                if (startPractice('difficult', state.prefs.level)) pushOnce(router, '/session');
                else pushOnce(router, '/practice');
              }}
            />
          ) : null}
        </View>

        {result.words.length > 0 ? (
          <Pane style={{ gap: 2 }}>
            <SectionTitle meta={`${result.words.length} words`}>This session</SectionTitle>
            {result.words.map((entry) => {
              const word = findEntry(entry.wordId);
              if (!word) return null;
              // Each word opens its own page: the moment after a session is
              // when a learner wants to look at the word they missed (B20).
              return (
                <Row
                  key={`${entry.wordId}-${entry.correct}`}
                  title={word.en}
                  subtitle={word.fa}
                  subtitleLanguage="fa"
                  onPress={() => pushOnce(router, `/word/${entry.wordId}`)}
                  right={
                    <Tag tone={entry.correct ? 'success' : 'error'}>
                      {entry.correct ? 'Correct' : 'Missed'}
                    </Tag>
                  }
                />
              );
            })}
          </Pane>
        ) : null}

        {/* The scope is part of the result, not only of the run that made it
            (B6): a level-scoped practice run and an all-level one end here with
            the same mode name, and this line is what tells them apart. */}
        <AppText variant="caption" tone="tertiary" testID="results-label">
          {result.mode ? `${PRACTICE_LABELS[result.mode]?.title ?? result.mode} · ` : ''}
          {sessionScopeLabel(result)} · Finished{' '}
          {new Date(result.finishedAt).toLocaleString()}.
        </AppText>
      </View>
    </V4Screen>
  );
}

function ResultsSkeleton() {
  const wide = useWide();
  const sectionGap = useSectionGap(18);
  return (
    <View style={{ paddingTop: 8, gap: sectionGap }}>
      <SkeletonGroup label="Loading Results" gap={sectionGap}>
        <Pane tone="scene" style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <SkeletonBlock width={110} height={14} radius={5} />
            <SkeletonBlock width={58} height={30} radius={999} />
          </View>
          <SkeletonBlock width="58%" height={28} radius={8} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <SkeletonBlock width={52} height={56} radius={12} />
            <SkeletonBlock width={58} height={14} radius={7} style={{ marginBottom: 7 }} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sectionGap }}>
            {[0, 1, 2, 3].map((stat) => (
              <View
                key={stat}
                style={{ flexGrow: 1, flexBasis: wide ? '20%' : '40%', gap: 6 }}
              >
                <SkeletonBlock width={64} height={30} radius={7} />
                <SkeletonBlock width={72} height={14} radius={4} />
              </View>
            ))}
          </View>
          <SkeletonText lines={wide ? 1 : 2} lineHeight={14} gap={5} />
        </Pane>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <SkeletonBlock width={136} height={52} radius={14} />
          <SkeletonBlock width={178} height={52} radius={14} />
        </View>

        <Pane style={{ gap: 2 }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: 12,
              minHeight: 32,
              alignItems: 'center',
            }}
          >
            <SkeletonBlock width={112} height={24} radius={7} />
            <SkeletonBlock width={54} height={12} radius={5} />
          </View>
          {[0, 1, 2, 3].map((row) => (
            <View
              key={row}
              style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              <View style={{ flex: 1, gap: 5 }}>
                <SkeletonBlock width="34%" height={16} radius={6} />
                <SkeletonBlock width="24%" height={12} radius={4} />
              </View>
              <SkeletonBlock width={72} height={28} radius={999} />
            </View>
          ))}
        </Pane>
      </SkeletonGroup>
    </View>
  );
}
