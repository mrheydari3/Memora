import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { pushOnce } from '../../services/navigation';
import { overview } from '../../services/engines/stats';
import { getWord } from '../../services/engines/curriculum';
import { dueCount, overdueCount, reviewQueue } from '../../services/engines/session';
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

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const due = useMemo(() => dueCount(state, now), [state, now]);
  const overdue = useMemo(() => overdueCount(state, now), [state, now]);
  const queue = useMemo(() => reviewQueue(state, now), [state, now]);
  const preview = queue
    .slice(0, 5)
    .map((id) => getWord(id))
    .filter((word): word is NonNullable<typeof word> => Boolean(word));

  const launch = () => {
    if (startReview()) pushOnce(router, '/session');
  };

  const begin = () => {
    if (state.session) setConflict(true);
    else launch();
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
          {due > 0 ? (
            <>
              <View style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                  <AppText
                    variant="display"
                    headingLevel={1}
                    style={typography.metric}
                  >
                    {count(due)}
                  </AppText>
                  <AppText variant="headline" tone="muted" style={{ paddingBottom: 7 }}>
                    {due === 1 ? 'word due' : 'words due'}
                  </AppText>
                </View>
                <AppText variant="body" tone="muted">
                  {overdue > 0
                    ? `${overdue} overdue — start with the oldest to keep intervals honest.`
                    : 'About ' + Math.max(1, Math.round((due * 8) / 60)) + ' min · recall first, then rate.'}
                </AppText>
              </View>
              <Meter
                value={Math.min(1, due / Math.max(1, state.prefs.dailyReviewLimit))}
                label="Review queue against today's limit"
              />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Tag>{state.prefs.dailyReviewLimit} daily limit</Tag>
                <Tag>{view.totalReviews > 0 ? `${percent(view.reviewAccuracy)} recall` : 'No recall data yet'}</Tag>
                <Tag>{view.streak} day streak</Tag>
              </View>
              <Button label={`Review ${count(due)} ${due === 1 ? 'word' : 'words'}`} onPress={begin} />
            </>
          ) : (
            <EmptyPanel
              title="Nothing is due right now"
              body="Reviews appear here when FSRS schedules them. Learning a new lesson adds words to this queue for tomorrow."
              action={{ label: 'Continue learning', onPress: () => pushOnce(router, '/learn') }}
            />
          )}
        </Pane>

        {preview.length > 0 ? (
          <Pane style={{ gap: 2 }}>
            <SectionTitle meta={`${due} waiting`}>Due queue</SectionTitle>
            {preview.map((word) => (
              <WordRow
                key={word.id}
                word={word}
                memory={state.memory[word.id]}
                onPress={() => pushOnce(router, `/word/${word.id}`)}
              />
            ))}
            <Button
              label="Review all due"
              variant="secondary"
              size="md"
              onPress={begin}
            />
          </Pane>
        ) : null}

        <Pane style={{ gap: 12 }}>
          <SectionTitle>Lifetime recall</SectionTitle>
          <StatStrip
            items={[
              { value: count(view.totalReviews), label: 'Reviews' },
              {
                value: view.totalReviews > 0 ? percent(view.reviewAccuracy) : '—',
                label: 'Accuracy',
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
