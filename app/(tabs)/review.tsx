import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { pushOnce } from '../../services/navigation';
import { overview } from '../../services/engines/stats';
import { findEntry } from '../../services/content/vocabulary';
import { reviewPlan } from '../../services/engines/session';
import { masteryOf } from '../../services/memory-engin/projections';
import { count, percent } from '../../services/engines/format';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  Meter,
  Pane,
  SectionTitle,
  StatStrip,
  Tag,
  V4Screen,
  WordRow,
  colors,
  radii,
} from '../../components/v4';
import { typography } from '../../theme/tokens';
import { SessionConflict, type SessionConflictAction } from '../../components/SessionConflict';

export default function ReviewScreen() {
  const router = useRouter();
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const startReview = useLearningStore((store) => store.startReview);
  const discard = useLearningStore((store) => store.discard);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const plan = useMemo(() => reviewPlan(state, now), [state, now]);
  const due = plan.due;
  const ready = plan.sessionSize;
  const overdue = plan.overdue;
  const preview = plan.ids
    .slice(0, 5)
    .map((id) => findEntry(id))
    .filter((word): word is NonNullable<typeof word> => Boolean(word));

  /**
   * Never a dead tap: the press either opens the review or says why not.
   *
   * A practice run left behind by an older build (or by another tab) used to
   * swallow it silently, because `startReview` refuses while any session is
   * "active". Practice never writes the schedule, so it is retired here instead
   * of blocking; a lesson or a review keeps its progress and asks first.
   */
  const launch = () => {
    if (startReview()) {
      setNotice(null);
      pushOnce(router, '/session');
      return;
    }
    setNotice('Nothing is due right now, so there is no review to start.');
  };

  const begin = () => {
    const active = state.session;
    if (active && active.kind === 'practice') {
      discard();
      launch();
      return;
    }
    if (active) {
      setConflict(true);
      return;
    }
    launch();
  };

  const resolveConflict = (action: SessionConflictAction) => {
    setConflict(false);
    if (action === 'resume') pushOnce(router, '/session');
    else if (action === 'start') {
      discard();
      launch();
    } else if (action === 'discard') discard();
  };

  if (!loaded) {
    return (
      <V4Screen title="Review" tabClearance>
        <AppText variant="body" tone="muted">
          Reading your review queue…
        </AppText>
      </V4Screen>
    );
  }

  return (
    <V4Screen
      title="Review"
      tabClearance
      actions={<Tag tone={overdue > 0 ? 'warning' : 'quiet'}>{overdue > 0 ? `${overdue} overdue` : 'On schedule'}</Tag>}
    >
      <View style={{ paddingTop: 8, gap: 18 }}>
        {conflict && state.session ? (
          <SessionConflict session={state.session} onAction={resolveConflict} startLabel="Start review" />
        ) : null}
        <Pane tone="scene" style={{ gap: 14 }}>
          <Eyebrow>Scheduled by FSRS</Eyebrow>
          {ready > 0 ? (
            <>
              <View style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                  <AppText
                    variant="display"
                    headingLevel={1}
                    style={typography.metric}
                  >
                    {count(ready)}
                  </AppText>
                  <AppText variant="headline" tone="muted" style={{ paddingBottom: 7 }}>
                    {ready === 1 ? 'word ready' : 'words ready'}
                  </AppText>
                </View>
                <AppText variant="body" tone="muted">
                  {overdue > 0
                    ? `${overdue} overdue · ${plan.used} of ${plan.limit} scheduled reviews done today.`
                    : `${plan.used} of ${plan.limit} scheduled reviews done today · recall first, then rate.`}
                </AppText>
              </View>
              <Meter
                value={Math.min(1, plan.used / Math.max(1, plan.limit))}
                label="Scheduled reviews today"
              />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Tag>{plan.allowance} left today</Tag>
                <Tag>{plan.limit} daily limit</Tag>
                <Tag>{view.totalReviews > 0 ? `${percent(view.reviewAccuracy)} review recall` : 'No review recall yet'}</Tag>
                <Tag>{view.streak} day streak</Tag>
              </View>
              <Button
                label={`Review ${count(ready)} ${ready === 1 ? 'word' : 'words'}`}
                icon="play"
                onPress={begin}
              />
              {notice ? (
                <AppText variant="bodySm" tone="warning" accessibilityRole="alert">
                  {notice}
                </AppText>
              ) : null}
            </>
          ) : due > 0 ? (
            <EmptyPanel
              icon="calendar-check"
              title="Today's review limit is reached"
              body={`${plan.used} of ${plan.limit} scheduled reviews done today. ${count(due)} ${due === 1 ? 'word is' : 'words are'} still due and will be available tomorrow.`}
              action={{ label: 'Practise instead', onPress: () => pushOnce(router, '/practice') }}
            />
          ) : (
            <EmptyPanel
              icon="check-circle"
              title="Nothing is due right now"
              body="Reviews appear here when FSRS schedules them. Learning a new lesson adds words to this queue for tomorrow."
              action={{ label: 'Continue learning', onPress: () => pushOnce(router, '/learn') }}
            />
          )}
        </Pane>

        {preview.length > 0 ? (
          <Pane style={{ gap: 2 }}>
            <SectionTitle meta={`${ready} ready · ${due} waiting`}>Due queue</SectionTitle>
            {preview.map((word) => (
              <WordRow
                key={word.id}
                word={word}
                memory={state.memory[word.id]}
                master={masteryOf(state, word.id).mastered}
                onPress={() => pushOnce(router, `/word/${word.id}`)}
              />
            ))}
            {ready > 0 ? (
              <Button
                label="Review all ready"
                icon="play"
                variant="secondary"
                size="md"
                onPress={begin}
              />
            ) : null}
          </Pane>
        ) : null}

        <Pane style={{ gap: 12 }}>
          <SectionTitle>Scheduled review record</SectionTitle>
          <StatStrip
            items={[
              { value: count(view.totalReviews), label: 'Scheduled reviews' },
              {
                value: view.totalReviews > 0 ? percent(view.reviewAccuracy) : '—',
                label: 'Review accuracy',
              },
              { value: count(view.mastered), label: 'Mastered' },
            ]}
          />
          <Eyebrow>Forecast</Eyebrow>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {view.forecast.map((day) => (
              <View
                key={day.key}
                style={{
                  minWidth: 54,
                  borderRadius: radii.control,
                  backgroundColor: colors.surfaceInset,
                  paddingVertical: 8,
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <AppText variant="body" weight="semibold">
                  {day.count}
                </AppText>
                <AppText variant="caption" tone="tertiary">
                  {day.label}
                </AppText>
              </View>
            ))}
          </View>
        </Pane>
      </View>
    </V4Screen>
  );
}
