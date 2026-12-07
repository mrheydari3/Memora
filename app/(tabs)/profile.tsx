import { useEffect, useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { pushOnce } from '../../services/navigation';
import { LEVELS, getLevel } from '../../services/engines/curriculum';
import { count, percent } from '../../services/engines/format';
import { achievements, levelProgress, overview } from '../../services/engines/stats';
import { nextLessonId, weakWordIds } from '../../services/engines/session';
import { Chip } from '../../components/Chip';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  HeaderIcon,
  LevelBadge,
  MaterialIcons,
  Meter,
  Pane,
  ProgressRail,
  Row,
  SectionTitle,
  StatStrip,
  Tag,
  V4Screen,
  colors,
  fills,
  iconSize,
  radii,
} from '../../components/v4';
import type { LevelCode } from '../../services/engines/types';

const ACHIEVEMENT_ICONS: Record<string, React.ComponentProps<typeof HeaderIcon>['icon']> = {
  sparkle: 'auto-awesome',
  book: 'menu-book',
  check: 'check-circle',
  clock: 'schedule',
  flame: 'local-fire-department',
  trophy: 'emoji-events',
  chart: 'insights',
  layers: 'layers',
  target: 'track-changes',
};

export default function ProfileScreen() {
  const router = useRouter();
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
  const difficult = weakWordIds(state, 60).length;
  const isNew = view.introduced === 0 && view.totalReviews === 0;

  if (!loaded) {
    return (
      <V4Screen title="Profile" tabClearance>
        <AppText variant="body" tone="muted">
          Reading your profile…
        </AppText>
      </V4Screen>
    );
  }

  return (
    <V4Screen
      title="Profile"
      tabClearance
      actions={
        <HeaderIcon
          icon="settings"
          label="Open Settings"
          onPress={() => pushOnce(router, '/settings')}
        />
      }
    >
      <View style={{ paddingTop: 8, gap: 18 }}>
        <Pane tone="scene" style={{ gap: 14 }}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, flexShrink: 1 }}>
              <LevelBadge code={level.code} />
              <Tag icon="local-fire-department">{view.streak} day streak</Tag>
            </View>
            <AppText variant="caption" tone="tertiary">
              {greetingLabel(now)}
            </AppText>
          </View>
          <View style={{ gap: 3 }}>
            <AppText variant="headline" headingLevel={2} style={{ letterSpacing: -0.3 }}>
              {level.code} · {level.name}
            </AppText>
            <AppText variant="bodySm" tone="muted">
              {count(progress.introduced)} of {count(progress.total)} words introduced ·{' '}
              {count(progress.completedLessons)} of {count(progress.lessons)} lessons complete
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
          <StatStrip
            items={[
              { value: count(view.introduced), label: 'Introduced' },
              { value: count(view.mastered), label: 'Mastered' },
              { value: count(view.totalReviews), label: 'Scheduled reviews' },
              {
                value: view.totalReviews > 0 ? percent(view.reviewAccuracy) : '—',
                label: 'Review recall',
              },
            ]}
          />
          {isNew ? (
            <EmptyPanel
              icon="insights"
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
          <SectionTitle meta="Open any level">Your level</SectionTitle>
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
            Changing level changes the Home recommendation and Practice default. It never locks a
            level or moves your progress.
          </AppText>
        </Pane>

        <View style={{ gap: 2 }}>
          <SectionTitle>Your record</SectionTitle>
          <Pane tone="inset" style={{ paddingVertical: 2 }}>
            <Row
              title="Statistics"
              subtitle="Scheduled reviews, recall, activity, forecast and coverage"
              icon="insights"
              onPress={() => pushOnce(router, '/statistics')}
            />
            <Row
              title="Achievements"
              subtitle={`${earned} of ${allAchievements.length} earned from measured activity`}
              icon="emoji-events"
              onPress={() => pushOnce(router, '/achievements' as never)}
            />
            <Row
              title="Saved words"
              subtitle={`${saved} ${saved === 1 ? 'word' : 'words'} bookmarked`}
              icon="bookmark"
              onPress={() => pushOnce(router, '/saved' as never)}
            />
            <Row
              title="Difficult words"
              subtitle={
                difficult > 0
                  ? `${difficult} ${difficult === 1 ? 'word' : 'words'} with a lapse or a miss`
                  : 'No difficult words recorded yet'
              }
              icon="error-outline"
              onPress={() => pushOnce(router, '/difficult' as never)}
            />
            <Row
              title="Settings"
              subtitle="Algorithm, offline data, speech and accessibility"
              icon="settings"
              onPress={() => pushOnce(router, '/settings')}
            />
          </Pane>
        </View>

        <Pane style={{ gap: 12 }}>
          <SectionTitle
            meta={
              <Pressable
                onPress={() => pushOnce(router, '/achievements' as never)}
                accessibilityRole="button"
                accessibilityLabel="See all achievements"
                style={{
                  minHeight: 44,
                  minWidth: 44,
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  marginVertical: -11,
                }}
              >
                <AppText variant="bodySm" tone="accent">
                  See all
                </AppText>
              </Pressable>
            }
          >
            Achievements
          </SectionTitle>
          {allAchievements.length > 0 ? (
            <View style={{ gap: 8 }}>
              {allAchievements.slice(0, 4).map((entry) => (
                <View
                  key={entry.id}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: radii.micro,
                      backgroundColor: entry.earned ? colors.accentActive : fills.tile,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <MaterialIcons
                      name={ACHIEVEMENT_ICONS[entry.icon] ?? 'star'}
                      size={iconSize.md}
                      color={entry.earned ? colors.primary : colors.outline}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                    <AppText variant="bodySm" weight="semibold" numberOfLines={1}>
                      {entry.title}
                    </AppText>
                    <AppText variant="caption" tone="tertiary">
                      {`${entry.progress} of ${entry.target} recorded`}
                    </AppText>
                  </View>
                  <Tag tone={entry.earned ? 'success' : 'quiet'}>
                    {entry.earned ? 'Earned' : 'Locked'}
                  </Tag>
                </View>
              ))}
            </View>
          ) : (
            <AppText variant="bodySm" tone="tertiary">
              No achievements are defined yet.
            </AppText>
          )}
        </Pane>

        <AppText variant="caption" tone="tertiary">
          Every number here is derived from reviews and lesson answers stored on this device. There
          is no XP or score that can rise without studying.
        </AppText>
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
