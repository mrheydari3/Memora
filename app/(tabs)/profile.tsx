import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { pushOnce } from '../../services/navigation';
import { LEVELS, getLevel } from '../../services/engines/curriculum';
import { count, percent } from '../../services/engines/format';
import { achievements, levelProgress, overview } from '../../services/engines/stats';
import { nextLessonId } from '../../services/engines/session';
import { weakWords } from '../../services/memory/policy/ranking';
import { Chip } from '../../components/Chip';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  HeaderIcon,
  LevelBadge,
  Meter,
  Pane,
  ProgressRail,
  Row,
  SectionTitle,
  StatStrip,
  V4Screen,
  colors,
  fills,
  spacing,
  useSectionGap,
} from '../../components/v4';
import { useResponsive } from '../../hooks/useResponsive';
import type { LevelCode } from '../../services/engines/types';
import { useRouteSkeletonTest } from '../../hooks/useRouteSkeletonTest';
import { useRouteHeroBox } from '../../components/RouteSkeletons';
import { ProfileSkeleton } from '../../components/RouteSkeletons';

export default function ProfileScreen() {
  const router = useRouter();
  const { mobile } = useResponsive();
  // 18px between sections is what the wide layout shipped with; the phone gets
  // the one 28px rhythm the rest of this release uses.
  const sectionGap = useSectionGap(18);
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const setLevel = useLearningStore((store) => store.setLevel);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const level = getLevel(state.prefs.level) ?? LEVELS[0];
  const progress = levelProgress(state, level.code);
  const allAchievements = useMemo(() => achievements(state, view), [state, view]);
  const earned = allAchievements.filter((entry) => entry.earned).length;
  const nextId = nextLessonId(state);
  const saved = state.bookmarks.length;
  const difficult = weakWords(state, 60, { now: new Date() }).length;
  const isNew = view.introduced === 0 && view.totalReviews === 0;

  const skeletonForced = useRouteSkeletonTest();
  const heroBox = useRouteHeroBox('profile');

  if (!loaded || skeletonForced) {
    return <ProfileSkeleton />;
  }

  return (
    <V4Screen
      title="You"
      tabClearance
      actions={
        <HeaderIcon
          icon="gear-six"
          label="Open Settings"
          onPress={() => pushOnce(router, '/settings')}
        />
      }
    >
      <View style={{ paddingTop: 8, gap: sectionGap }}>
        <Pane tone="scene" testID="route-hero" style={{ gap: 14, minHeight: heroBox }}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}
          >
            {/* The streak is one of the three figures below. It used to be
                printed here as a chip as well, so You stated the same count
                twice in the hero (5.0, B19). */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, flexShrink: 1 }}>
              <LevelBadge code={level.code} />
            </View>
            <AppText variant="caption" tone="tertiary">
              {greetingLabel(now)}
            </AppText>
          </View>
          <View style={{ gap: 3 }}>
            <AppText variant="headline" headingLevel={2} style={{ letterSpacing: -0.3 }}>
              {level.code} · {level.name}
            </AppText>
            {/* The introduced count is in the strip below; this line keeps the
                lesson count, which nothing else on the page states. */}
            <AppText variant="bodySm" tone="muted">
              {count(progress.completedLessons)} of {count(progress.lessons)} lessons done
            </AppText>
          </View>
          <ProgressRail
            label="Level progress"
            segments={[
              { value: progress.mastered, color: colors.success, label: 'Mastered' },
              {
                value: Math.max(0, progress.introduced - progress.mastered),
                color: colors.warning,
                label: 'Learning',
              },
              {
                value: Math.max(0, progress.total - progress.introduced),
                color: fills.track,
                label: 'Not started',
              },
            ]}
          />
          {/*
           * Profile owns personal progress, not the analysis. The four-figure
           * strip here (with scheduled reviews and review recall) was the same
           * set Statistics prints in full; three local numbers stay, and the
           * Statistics row below is the one door to the measured record.
           */}
          <StatStrip
            items={[
              { value: count(view.introduced), label: 'Words started' },
              { value: count(view.mastered), label: 'Mastered' },
              { value: count(view.streak), label: 'Day streak' },
            ]}
          />
          {isNew ? (
            <EmptyPanel
              icon="chart-line-up"
              title="Your record starts with one word"
              body="Finish a short lesson and this page will show your streak, mastery and achievements from real activity."
              action={{
                label: nextId ? 'Start your first lesson' : 'Open Learn',
                onPress: () =>
                  pushOnce(router, nextId ? `/lesson/${nextId}` : '/learn'),
              }}
            />
          ) : null}
        </Pane>

        <Pane style={{ gap: 10 }}>
          <SectionTitle meta={mobile ? undefined : 'Open any level'}>Your level</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {LEVELS.map((entry) => (
              <Chip
                key={entry.code}
                label={entry.code}
                accessibilityLabel={`${entry.code} ${entry.name}${entry.code === level.code ? ', current level' : ''}`}
                active={entry.code === level.code}
                onPress={() => setLevel(entry.code as LevelCode)}
              />
            ))}
          </View>
          <AppText variant="caption" tone="tertiary">
            Changes the Today recommendation and the Practice default. It never locks a level
            or moves your progress.
          </AppText>
        </Pane>

        <View style={{ gap: 2 }}>
          <SectionTitle>Your record</SectionTitle>
          <Pane tone="inset" style={{ paddingVertical: 2 }}>
            <Row
              title="Statistics"
              subtitle="Reviews, recall, activity, forecast and your levels"
              icon="chart-bar"
              onPress={() => pushOnce(router, '/statistics')}
            />
            <Row
              title="Achievements"
              subtitle={`${earned} of ${allAchievements.length} earned from measured activity`}
              icon="trophy"
              onPress={() => pushOnce(router, '/achievements' as never)}
            />
            <Row
              title="Saved words"
              subtitle={`${saved} ${saved === 1 ? 'word' : 'words'} bookmarked`}
              icon="bookmark-simple"
              onPress={() => pushOnce(router, '/saved' as never)}
            />
            <Row
              title="Difficult words"
              subtitle={
                difficult > 0
                  ? `${difficult} ${difficult === 1 ? 'word' : 'words'} you have missed`
                  : 'No difficult words recorded yet'
              }
              icon="lightning"
              onPress={() => pushOnce(router, '/difficult' as never)}
            />
            {/* One Settings door: the app-bar gear. The row here was a second,
                identical door on the same screen (5.0, B19). */}
          </Pane>
        </View>
      </View>
    </V4Screen>
  );
}

function greetingLabel(now: Date) {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
