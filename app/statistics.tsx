import { useEffect, useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { useToday } from '../hooks/useToday';
import { pushOnce } from '../services/navigation';
import {
  addDays,
  localDateKey,
  count,
  durationLabel,
  percent,
  startOfDay,
} from '../services/engines/format';
import { overview } from '../services/engines/stats';
import { ledgerAnswers } from '../services/memory/ledgerProjections';
import { findEntry } from '../services/content/vocabulary';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  Meter,
  Pane,
  Row,
  SectionTitle,
  SkeletonBlock,
  SkeletonGroup,
  SkeletonText,
  StatStrip,
  Tag,
  V4Screen,
  colors,
  radii,
  spacing,
  useSectionGap,
} from '../components/v4';
import { Chip } from '../components/Chip';
import { MiniBarChart } from '../components/MiniBarChart';

/**
 * The record is a measurement over a chosen span. Before 5.0 the page said
 * "in this range" with no control, and every total was all time, so the words
 * and the numbers disagreed. The range below is real: the four figures, the
 * activity chart and the section copy are computed from it.
 */
type RangeKey = '7d' | '30d' | 'all';

const RANGES: { key: RangeKey; label: string; caption: string }[] = [
  { key: '7d', label: '7 days', caption: 'Last 7 days' },
  { key: '30d', label: '30 days', caption: 'Last 30 days' },
  { key: 'all', label: 'All time', caption: 'All time' },
];

const DAY_MS = 86_400_000;

type Bar = { value: number; label: string; highlight?: boolean };

export default function StatisticsScreen() {
  const router = useRouter();
  const sectionGap = useSectionGap(18);
  // Four forecast days a row on a phone; the wide layout keeps its fixed cells.
  const { width: viewportWidth } = useWindowDimensions();
  const forecastBasis = viewportWidth < 768 ? '22%' : 72;
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const [range, setRange] = useState<RangeKey>('7d');

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const rangeText = RANGES.find((entry) => entry.key === range) ?? RANGES[0];

  // The range starts at the beginning of its first day, so a review made this
  // morning counts in every range and a week means seven whole local days.
  const since = useMemo(() => {
    if (range === 'all') return null;
    const days = range === '7d' ? 7 : 30;
    return addDays(startOfDay(now), -(days - 1)).getTime();
  }, [range, now]);

  const inRange = useMemo(() => {
    return (at: string) => {
      if (since === null) return true;
      const time = Date.parse(at);
      return Number.isFinite(time) && time >= since;
    };
  }, [since]);

  /**
   * The scheduled reviews, from the ledger (5.1.0).
   *
   * A practice answer never reschedules, so it is not a review. A Learning or
   * Relearning step repeats an FSRS step instead of answering a scheduled
   * review, and `stateBefore` is what tells it apart; rows written before that
   * field existed count, the same rule the review allowance uses.
   */
  const scheduled = useMemo(
    () =>
      ledgerAnswers(state).filter(
        (row) =>
          row.source !== 'practice' &&
          (row.stateBefore === undefined || row.stateBefore === 'Review')
      ),
    [state.ledger]
  );

  const rangeReviews = useMemo(
    () => scheduled.filter((review) => inRange(review.at)),
    [scheduled, inRange]
  );

  const recalled = useMemo(() => {
    if (rangeReviews.length === 0) return null;
    const hit = rangeReviews.filter((row) => row.correct === true).length;
    return hit / rangeReviews.length;
  }, [rangeReviews]);

  const rangeDays = useMemo(() => {
    const days = new Set<string>();
    for (const row of ledgerAnswers(state)) if (inRange(row.at)) days.add(localDateKey(row.at));
    for (const result of state.practice) if (inRange(result.at)) days.add(localDateKey(result.at));
    for (const entry of state.studyLog) if (inRange(entry.at)) days.add(localDateKey(entry.at));
    return days.size;
  }, [state.ledger, state.practice, state.studyLog, inRange]);

  const rangeStudyMs = useMemo(
    () =>
      state.studyLog.reduce((sum, entry) => (inRange(entry.at) ? sum + entry.ms : sum), 0),
    [state.studyLog, inRange]
  );

  /**
   * Bars for the chosen span. Seven days are single days, thirty days are
   * single days with a label every fifth one, and all time is one bar per month
   * from the first recorded review to this month.
   */
  const chart = useMemo<{ bars: Bar[]; total: number; title: string; empty: string }>(() => {
    if (range !== 'all') {
      const days = range === '7d' ? 7 : 30;
      const counts = new Map<string, number>();
      for (const row of scheduled) {
        const key = localDateKey(row.at);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const bars: Bar[] = Array.from({ length: days }, (_, index) => {
        const date = addDays(startOfDay(now), index - (days - 1));
        const key = localDateKey(date);
        const isToday = index === days - 1;
        const showLabel = days === 7 || isToday || index % 5 === 4;
        return {
          value: counts.get(key) ?? 0,
          label: showLabel
            ? days === 7
              ? date.toLocaleDateString('en-US', { weekday: 'narrow' })
              : String(date.getDate())
            : '',
          highlight: isToday,
        };
      });
      return {
        bars,
        total: bars.reduce((sum, bar) => sum + bar.value, 0),
        title: days === 7 ? 'This week' : 'Last 30 days',
        empty: `No reviews in the last ${days} days.`,
      };
    }

    const counts = new Map<string, number>();
    let oldest = now.getTime();
    for (const row of scheduled) {
      const time = Date.parse(row.at);
      if (!Number.isFinite(time)) continue;
      const date = new Date(time);
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (time < oldest) oldest = time;
    }
    const base = startOfDay(now);
    const first = new Date(oldest);
    const months =
      (base.getFullYear() - first.getFullYear()) * 12 + (base.getMonth() - first.getMonth()) + 1;
    // One bar per month, capped at three years so an old library still reads.
    const span = Math.min(36, Math.max(1, months));
    const bars: Bar[] = Array.from({ length: span }, (_, index) => {
      const date = new Date(base.getFullYear(), base.getMonth() - (span - 1 - index), 1);
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      return {
        value: counts.get(key) ?? 0,
        label: date.toLocaleDateString('en-US', { month: 'narrow' }),
        highlight: index === span - 1,
      };
    });
    return {
      bars,
      total: bars.reduce((sum, bar) => sum + bar.value, 0),
      title: 'All time',
      empty: 'No reviews recorded yet.',
    };
  }, [range, scheduled, now]);

  const hasActivity =
    rangeReviews.length > 0 ||
    state.practice.some((result) => inRange(result.at)) ||
    state.studyLog.some((entry) => inRange(entry.at));

  if (!loaded) {
    return (
      <V4Screen title="Statistics" back>
        <StatisticsSkeleton />
      </V4Screen>
    );
  }

  return (
    <V4Screen title="Statistics" back>
      <View style={{ paddingTop: 8, gap: sectionGap }}>
        <Pane tone="scene" style={{ gap: 12 }}>
          <Eyebrow>{`${rangeText.caption} · on this device`}</Eyebrow>
          <SectionTitle level={2}>Your record</SectionTitle>
          {/* One control, and every figure below it answers to it. */}
          <View
            style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}
            accessibilityRole="radiogroup"
            accessibilityLabel="Statistics range"
          >
            {RANGES.map((option) => (
              <Chip
                key={option.key}
                label={option.label}
                accessibilityLabel={`Show the ${option.caption} range`}
                active={range === option.key}
                onPress={() => setRange(option.key)}
              />
            ))}
          </View>
          <StatStrip
            items={[
              { value: count(rangeReviews.length), label: 'Reviews done' },
              { value: recalled === null ? '—' : percent(recalled), label: 'Recalled' },
              { value: count(rangeDays), label: 'Days studied' },
              { value: durationLabel(rangeStudyMs), label: 'Time studied' },
            ]}
          />
          {/* One line where three chips used to restate the figures above. */}
          <AppText variant="caption" tone="tertiary">
            {view.streak} day streak · longest {view.longestStreak} ·{' '}
            {view.estimatedRetention === null
              ? 'no recall data in this range'
              : `${percent(view.estimatedRetention)} expected recall`}
          </AppText>
        </Pane>

        {!hasActivity ? (
          <EmptyPanel
            icon="chart-bar"
            title="No activity in this range yet"
            body="Statistics fill from real reviews, lessons and practice. Finish one session and this page starts measuring."
            action={{ label: 'Go to Today', onPress: () => pushOnce(router, '/home') }}
          />
        ) : null}

        <Pane style={{ gap: 12 }}>
          <SectionTitle
            meta={`${count(chart.total)} ${chart.total === 1 ? 'review' : 'reviews'}`}
          >
            {chart.title}
          </SectionTitle>
          <MiniBarChart
            data={chart.bars}
            height={90}
            showValues={range === '7d'}
            staticBars
            emptyLabel={chart.empty}
          />
        </Pane>

        <Pane style={{ gap: 10 }}>
          <SectionTitle meta="Next 7 days">Forecast</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {view.forecast.map((day) => (
              <View
                key={day.key}
                style={{
                  // Four days a row on a phone: seven cells then read 4 + 3
                  // instead of 3 + 3 + a single stranded day.
                  flexGrow: 1,
                  flexBasis: forecastBasis,
                  minWidth: 64,
                  borderRadius: radii.control,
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
        </Pane>

        <Pane style={{ gap: 12 }}>
          <SectionTitle meta={`${count(view.introduced)} started`}>Your words by level</SectionTitle>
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
          <SectionTitle meta={`${view.weakness.length} found`}>Words to work on</SectionTitle>
          {view.weakness.length > 0 ? (
            view.weakness.map((entry) => {
              const word = findEntry(entry.word.id) ?? entry.word;
              // The gloss and the reasons are separate runs: a Persian word
              // inside an English reason line has its order decided by bidi, so
              // the two never share a string (5.0, B16).
              return (
                <View key={entry.word.id} style={{ gap: 4, paddingBottom: 6 }}>
                  <Row
                    title={word.en}
                    subtitle={word.fa}
                    subtitleLanguage="fa"
                    onPress={() => pushOnce(router, `/word/${word.id}`)}
                  />
                  {entry.reasons.length > 0 ? (
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      {entry.reasons.map((reason) => (
                        <Tag key={reason} tone="warning">
                          {reason}
                        </Tag>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })
          ) : (
            <AppText variant="bodySm" tone="tertiary" style={{ paddingVertical: 10 }}>
              No word needs work right now. Words you forget appear here, with the reason they
              were added.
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

        {/*
         * One note for the whole page. Each chart used to carry its own caption,
         * and two of them repeated the reading rule the labels already show.
         */}
        <AppText variant="caption" tone="tertiary">
          The four figures and the chart follow the range you choose; the streak, the forecast and
          the level coverage are always all time. The charts count the reviews you finished in each
          day or month, and the accent bar is the current one. Practice is activity, never a review
          or a schedule change.
        </AppText>
      </View>
    </V4Screen>
  );
}

function StatisticsSkeleton() {
  const { width } = useWindowDimensions();
  const sectionGap = useSectionGap(18);
  const forecastBasis = width < 768 ? '22%' : 72;
  const fourAcross = width >= 700;
  const narrow = width < 360;
  return (
    <View style={{ paddingTop: 8, gap: sectionGap }}>
      <SkeletonGroup label="Loading Statistics" gap={sectionGap}>
        <Pane tone="scene" style={{ gap: 9 }}>
          <SkeletonText lines={narrow ? 2 : 1} lineHeight={14} gap={5} lastLineWidth="54%" />
          <SkeletonBlock width={124} height={28} radius={7} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sectionGap }}>
            {[0, 1, 2, 3].map((stat) => (
              <View
                key={stat}
                style={{ flexGrow: 1, flexBasis: fourAcross ? '20%' : '40%', gap: 6 }}
              >
                <SkeletonBlock width={62} height={30} radius={7} />
                <SkeletonBlock width={70} height={14} radius={4} />
              </View>
            ))}
          </View>
          {narrow || !fourAcross ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <SkeletonBlock width={100} height={30} radius={999} />
                <SkeletonBlock width={92} height={30} radius={999} />
              </View>
              <SkeletonBlock width={158} height={30} radius={999} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SkeletonBlock width={100} height={30} radius={999} />
              <SkeletonBlock width={92} height={30} radius={999} />
              <SkeletonBlock width={158} height={30} radius={999} />
            </View>
          )}
        </Pane>

        <Pane style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <SkeletonBlock width={88} height={22} radius={7} />
            <SkeletonBlock width={64} height={10} radius={5} />
          </View>
          <View style={{ gap: 4 }}>
            <View style={{ height: 12, flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              {[0, 1, 2, 3, 4, 5, 6].map((tick) => (
                <SkeletonBlock key={tick} width={10} height={10} radius={3} />
              ))}
            </View>
            <View style={{ height: 95, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
              {[56, 74, 64, 90, 70, 82, 52].map((height, bar) => (
                <SkeletonBlock key={bar} height={height} radius={4} style={{ flex: 1 }} />
              ))}
            </View>
            <View style={{ height: 12, flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              {[0, 1, 2, 3, 4, 5, 6].map((label) => (
                <SkeletonBlock key={label} width={10} height={10} radius={3} />
              ))}
            </View>
          </View>
          <SkeletonText lines={width < 420 ? 2 : 1} lineHeight={14} gap={4} lastLineWidth="54%" />
        </Pane>

        <Pane style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <SkeletonBlock width={78} height={22} radius={7} />
            <SkeletonBlock width={68} height={10} radius={5} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[0, 1, 2, 3, 4, 5, 6].map((day) => (
              <View
                key={day}
                style={{
                  flexGrow: 1,
                  flexBasis: forecastBasis,
                  minWidth: 64,
                  minHeight: 69,
                  borderRadius: radii.control,
                  backgroundColor: colors.surfaceInset,
                  paddingVertical: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                }}
              >
                <SkeletonBlock width={24} height={16} radius={6} />
                <SkeletonBlock width={28} height={12} radius={4} />
              </View>
            ))}
          </View>
          <SkeletonBlock width="82%" height={16} radius={5} />
        </Pane>

        <Pane style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <SkeletonBlock width={108} height={22} radius={7} />
            <SkeletonBlock width={84} height={10} radius={5} />
          </View>
          {[0, 1, 2, 3, 4].map((level) => (
            <View key={level} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <SkeletonBlock width={92} height={18} radius={6} />
                <SkeletonBlock width={30} height={14} radius={5} />
              </View>
              <SkeletonBlock height={8} radius={999} />
              <SkeletonBlock width={146} height={14} radius={4} />
            </View>
          ))}
        </Pane>

        <Pane style={{ gap: 2 }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              minHeight: 32,
              alignItems: 'center',
            }}
          >
            <SkeletonBlock width={92} height={22} radius={7} />
            <SkeletonBlock width={70} height={10} radius={5} />
          </View>
          {[0, 1, 2].map((row) => (
            <View
              key={row}
              style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <View style={{ flex: 1, gap: 5 }}>
                <SkeletonBlock width="34%" height={12} radius={6} />
                <SkeletonBlock width="54%" height={9} radius={4} />
              </View>
              <SkeletonBlock width={66} height={22} radius={999} />
            </View>
          ))}
        </Pane>

        <SkeletonText lines={2} lineHeight={9} />
      </SkeletonGroup>
    </View>
  );
}
