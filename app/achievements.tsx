import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useLearningStore } from '../store/useLearningStore';
import { useToday } from '../hooks/useToday';
import { achievements, overview } from '../services/engines/stats';
import { count, percent } from '../services/engines/format';
import {
  AppText,
  EmptyPanel,
  Eyebrow,
  Icon,
  Meter,
  Pane,
  SectionTitle,
  StatStrip,
  Tag,
  V4Screen,
  colors,
  fills,
  iconSize,
  radii,
  spacing,
  useSectionGap,
} from '../components/v4';
import { useRouteSkeletonTest } from '../hooks/useRouteSkeletonTest';
import { useRouteHeroBox } from '../components/RouteSkeletons';
import { AchievementsSkeleton } from '../components/RouteSkeletons';

const ICONS: Record<string, React.ComponentProps<typeof Icon>['name']> = {
  sparkle: 'sparkle',
  book: 'book-open-text',
  check: 'check-circle',
  clock: 'clock',
  flame: 'flame',
  trophy: 'trophy',
  chart: 'chart-line-up',
  layers: 'stack',
  target: 'crosshair',
};

export default function AchievementsScreen() {
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const sectionGap = useSectionGap(18);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const all = useMemo(() => achievements(state, view), [state, view]);
  const earned = all.filter((entry) => entry.earned).length;

  const skeletonForced = useRouteSkeletonTest();
  const heroBox = useRouteHeroBox('achievements');

  if (!loaded || skeletonForced) {
    return <AchievementsSkeleton />;
  }

  return (
    <V4Screen title="Achievements" back maxWidth={760}>
      <View style={{ paddingTop: 8, gap: sectionGap }}>
        <Pane tone="scene" testID="route-hero" style={{ gap: 12, minHeight: heroBox }}>
          <Eyebrow>Measured milestones</Eyebrow>
          <SectionTitle level={2}>Your milestones</SectionTitle>
          <StatStrip
            items={[
              { value: `${earned}/${all.length}`, label: 'Earned' },
              { value: count(view.introduced), label: 'Words started' },
              { value: count(view.totalReviews), label: 'Reviews done' },
              { value: view.streak, label: 'Current streak' },
            ]}
          />
          <Meter
            value={earned / Math.max(1, all.length)}
            label="Achievements earned"
          />
          <AppText variant="caption" tone="tertiary">
            Percent complete: {percent(earned / Math.max(1, all.length))}. A milestone is earned
            from recorded activity, never from opening a screen.
          </AppText>
        </Pane>

        {all.length === 0 ? (
          <EmptyPanel
            icon="trophy"
            title="No achievements yet"
            body="Milestones appear here once activity is recorded."
          />
        ) : (
          <View style={{ gap: 10 }}>
            <SectionTitle meta={`${all.length} milestones`}>All achievements</SectionTitle>
            {all.map((entry) => (
              <Pane key={entry.id} style={{ gap: 10, opacity: entry.earned ? 1 : 0.85 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: radii.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: entry.earned ? colors.accentActive : fills.tile,
                    }}
                  >
                    <Icon
                      name={ICONS[entry.icon] ?? 'star'}
                      size={iconSize.xl}
                      color={entry.earned ? colors.primary : colors.outline}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                    <AppText variant="body" weight="semibold">
                      {entry.title}
                    </AppText>
                    <AppText variant="caption" tone="tertiary">
                      {entry.blurb}
                    </AppText>
                  </View>
                  <Tag tone={entry.earned ? 'success' : 'quiet'}>
                    {entry.earned ? 'Earned' : 'Locked'}
                  </Tag>
                </View>
                <Meter
                  value={entry.progress / Math.max(1, entry.target)}
                  label={`${entry.title}: ${entry.progress} of ${entry.target}`}
                  color={entry.earned ? colors.success : colors.primary}
                  height={6}
                />
                <AppText variant="caption" tone="tertiary">
                  {entry.earned
                    ? `Earned · ${entry.progress} of ${entry.target} recorded`
                    : `${entry.progress} of ${entry.target} recorded`}
                </AppText>
              </Pane>
            ))}
          </View>
        )}

        <AppText variant="caption" tone="tertiary">
          Evidence is stored locally with your learning state. There are no hidden multipliers or
          badges that can be unlocked by tapping.
        </AppText>
      </View>
    </V4Screen>
  );
}
