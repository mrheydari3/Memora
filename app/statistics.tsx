import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { useToday } from '../hooks/useToday';
import { pushOnce } from '../services/navigation';
import { localDateKey, count, durationLabel, percent } from '../services/engines/format';
import { overview } from '../services/engines/stats';
import { getWord } from '../services/engines/curriculum';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  Meter,
  Pane,
  Row,
  SectionTitle,
  StatStrip,
  Tag,
  V4Screen,
  colors,
} from '../components/v4';
import { MiniBarChart } from '../components/MiniBarChart';

export default function StatisticsScreen() {
  const router = useRouter();
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const activeDays = useMemo(() => {
    const days = new Set<string>();
    for (const review of state.reviews) days.add(localDateKey(review.at));
    for (const result of state.practice) days.add(localDateKey(result.at));
    for (const entry of state.studyLog) days.add(localDateKey(entry.at));
    return days.size;
  }, [state]);
  const hasActivity = view.totalReviews > 0 || state.practice.length > 0 || state.studyLog.length > 0;

  return (
    <V4Screen title="Statistics" back>
      <View style={{ paddingTop: 8, gap: 18 }}>
        <Pane tone="scene" style={{ gap: 12 }}>
          <Eyebrow>All time · measured on this device</Eyebrow>
          <SectionTitle level={2}>Your record</SectionTitle>
          <StatStrip
            items={[
              { value: count(view.totalReviews), label: 'Reviews' },
              {
                value: view.totalReviews > 0 ? percent(view.reviewAccuracy) : '—',
                label: 'Recall accuracy',
              },
              { value: count(activeDays), label: 'Active days' },
              { value: durationLabel(view.studyMs), label: 'Study time' },
            ]}
          />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Tag tone="accent">{view.streak} day streak</Tag>
            <Tag>Longest {view.longestStreak}</Tag>
            {view.totalReviews > 0 ? (
              <Tag>{percent(view.estimatedRetention)} estimated retention</Tag>
            ) : (
              <Tag>No recall data yet</Tag>
            )}
          </View>
        </Pane>

        {!hasActivity ? (
          <EmptyPanel
            title="No activity in this range yet"
            body="Statistics fill from real reviews, lessons and practice. Finish one session and this page starts measuring."
            action={{ label: 'Go to Home', onPress: () => pushOnce(router, '/home') }}
          />
        ) : null}

        <Pane style={{ gap: 12 }}>
          <SectionTitle
            meta={`${count(view.activity.reduce((sum, day) => sum + day.count, 0))} ${
              view.activity.reduce((sum, day) => sum + day.count, 0) === 1 ? 'review' : 'reviews'
            }`}
          >
            This week
          </SectionTitle>
          <MiniBarChart
            data={view.activity.map((day, index) => ({
              value: day.count,
              label: day.label,
              highlight: index === view.activity.length - 1,
            }))}
            height={90}
            showValues
            emptyLabel="No reviews in the last seven days."
          />
          <AppText variant="caption" tone="tertiary">
            Reviews recorded per day. The accent bar is today.
          </AppText>
        </Pane>

        <Pane style={{ gap: 10 }}>
          <SectionTitle meta="Next 7 days">Forecast</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {view.forecast.map((day) => (
              <View
                key={day.key}
                style={{
                  flexGrow: 1,
                  flexBasis: 72,
                  minWidth: 64,
                  borderRadius: 12,
                  backgroundColor: colors.surfaceInset,
                  paddingVertical: 10,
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
          <AppText variant="caption" tone="tertiary">
            Words already scheduled to come due. Forecast changes only when a review is rated.
          </AppText>
        </Pane>

        <Pane style={{ gap: 12 }}>
          <SectionTitle meta={`${count(view.introduced)} introduced`}>Level coverage</SectionTitle>
          {view.levels.map((level) => (
            <View key={level.code} style={{ gap: 5 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <AppText variant="bodySm" weight="semibold">
                  {level.code} · {level.name}
                </AppText>
                <AppText variant="caption" tone="tertiary">
                  {percent(level.coverage, level.coverage > 0 && level.coverage < 0.1 ? 1 : 0)}
                </AppText>
              </View>
              <Meter value={level.coverage} label={`${level.code} coverage`} />
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <AppText variant="caption" tone="tertiary">
                  {count(level.introduced)} / {count(level.total)} words
                </AppText>
                <AppText variant="caption" tone="tertiary">
                  {count(level.mastered)} mastered
                </AppText>
                {level.due > 0 ? (
                  <AppText variant="caption" tone="accent">
                    {level.due} due
                  </AppText>
                ) : null}
              </View>
            </View>
          ))}
        </Pane>

        <Pane style={{ gap: 2 }}>
          <SectionTitle meta={`${view.weakness.length} identified`}>Weakness</SectionTitle>
          {view.weakness.length > 0 ? (
            view.weakness.map((entry) => {
              const word = getWord(entry.word.id) ?? entry.word;
              return (
                <Row
                  key={entry.word.id}
                  title={word.en}
                  subtitle={`${word.fa} · ${entry.reasons.join(' · ')}`}
                  onPress={() => pushOnce(router, `/word/${word.id}`)}
                  right={<Tag tone="warning">{entry.reasons[0] ?? 'Needs work'}</Tag>}
                />
              );
            })
          ) : (
            <AppText variant="bodySm" tone="tertiary" style={{ paddingVertical: 10 }}>
              No weakness is recorded. Lapses and missed answers appear here with the evidence that
              put them there.
            </AppText>
          )}
          {view.weakness.length > 0 ? (
            <Button
              label="Practise difficult words"
              variant="secondary"
              size="md"
              onPress={() => pushOnce(router, '/practice')}
            />
          ) : null}
        </Pane>

        <AppText variant="caption" tone="tertiary">
          All-time totals. Practice is counted as activity but never as a review or a change to the
          schedule.
        </AppText>
      </View>
    </V4Screen>
  );
}
