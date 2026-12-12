import { useEffect } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useTextScale } from '../../hooks/useTextScale';
import { pushOnce } from '../../services/navigation';
import { LEVELS, getLesson, getLevel, toneForLevel } from '../../services/engines/curriculum';
import { count, percent } from '../../services/engines/format';
import { pickNextLesson } from '../../services/engines/session';
import { levelProgress } from '../../services/engines/stats';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  LevelBadge,
  Meter,
  Pane,
  SectionTitle,
  StatStrip,
  Tag,
  V4Screen,
  colors,
  fills,
  radii,
  spacing,
  useSectionGap,
} from '../../components/v4';
import { HapticPressable } from '../../components/haptics/HapticPressable';
import { useRouteSkeletonTest } from '../../hooks/useRouteSkeletonTest';
import { useRouteHeroBox } from '../../components/RouteSkeletons';
import { LevelSkeleton } from '../../components/RouteSkeletons';

export default function LevelScreen() {
  const { largeText } = useTextScale();
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const sectionGap = useSectionGap(20);
  const state = useLearningStore((store) => store.state);
  const level = getLevel(code ?? '');
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const startLesson = useLearningStore((store) => store.startLesson);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const skeletonForced = useRouteSkeletonTest();
  const heroBox = useRouteHeroBox('level');

  if (!loaded || skeletonForced) {
    return <LevelSkeleton />;
  }

  if (!level) {
    return (
      <V4Screen title="Level" back>
        <EmptyPanel
          icon="map-trifold"
          title="That level does not exist"
          body="The curriculum has five levels: A1, A2, B1, B2 and C1."
          action={{ label: 'Go to Learn', onPress: () => pushOnce(router, '/learn') }}
        />
      </V4Screen>
    );
  }

  const stats = levelProgress(state, level.code);
  const nextId = pickNextLesson(state, level.code);
  const next = nextId ? getLesson(nextId) : null;
  /**
   * A control labelled Start starts the lesson (5.0 rule 2, B11).
   *
   * The hero said "Continue" and opened the lesson page, which then asked
   * "Start lesson" again — two presses and two labels for one intention, while
   * the lesson buttons on the same screen started the session. Now every Start
   * and Continue control starts a run, and a row named by a lesson opens that
   * lesson's page.
   */
  const beginLesson = (lessonId: string) => {
    if (state.session) {
      pushOnce(router, '/session');
      return;
    }
    if (startLesson(lessonId)) pushOnce(router, '/session');
    else pushOnce(router, `/lesson/${lessonId}`);
  };
  const index = LEVELS.findIndex((entry) => entry.code === level.code);
  const previous = index > 0 ? LEVELS[index - 1] : null;
  const following = index < LEVELS.length - 1 ? LEVELS[index + 1] : null;

  return (
    <V4Screen title={`${level.code} · ${level.name}`} back>
      <View style={{ paddingTop: 8, gap: sectionGap }}>
        <Pane tone="scene" testID="route-hero" style={{ gap: 14, minHeight: heroBox }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <LevelBadge code={level.code} />
            {stats.due > 0 ? <Tag tone="accent">{stats.due} to review</Tag> : null}
          </View>
          <AppText variant="body" tone="muted">
            {level.blurb}
          </AppText>
          <StatStrip
            items={[
              { value: count(stats.introduced), label: 'Words started' },
              { value: count(stats.learning), label: 'Still learning' },
              { value: count(stats.mastered), label: 'Mastered' },
            ]}
          />
          <View style={{ gap: 6 }}>
            <Meter value={stats.coverage} label="Level progress" />
            <AppText variant="caption" tone="tertiary">
              {percent(stats.coverage)} of {count(stats.total)} words started ·{' '}
              {count(stats.lessons - stats.completedLessons)} lessons left
            </AppText>
          </View>
          {next ? (
            <Button
              label={
                stats.completedLessons >= stats.lessons
                  ? `Revisit · ${next.name}`
                  : stats.completedLessons === 0
                    ? `Start · ${next.name}`
                    : `Continue · ${next.name}`
              }
              onPress={() => beginLesson(next.id)}
            />
          ) : null}
        </Pane>

        <View style={{ gap: 12 }}>
          <SectionTitle meta={`${level.units.length} units`}>Units</SectionTitle>
          {level.units.map((unit) => {
            const done = unit.lessons.filter((lesson) => state.lessons[lesson.id]?.completedAt).length;
            return (
              <Pane key={unit.id} style={{ gap: 10 }}>
                <View
                  style={{
                    flexDirection: largeText ? 'column' : 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 8,
                    alignItems: largeText ? 'flex-start' : undefined,
                  }}
                >
                  <View style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <AppText variant="body" weight="semibold">
                      {unit.name}
                    </AppText>
                    <AppText variant="caption" tone="tertiary">
                      {unit.range} · {done}/{unit.lessons.length} complete
                    </AppText>
                  </View>
                  <Tag tone={done === unit.lessons.length ? 'success' : 'quiet'}>
                    {done === unit.lessons.length ? 'Complete' : `${done}/${unit.lessons.length}`}
                  </Tag>
                </View>
                <View style={{ gap: 2 }}>
                  {unit.lessons.map((lesson) => {
                    const introduced = lesson.wordIds.filter((id) => state.memory[id]?.introducedAt).length;
                    const completed = Boolean(state.lessons[lesson.id]?.completedAt);
                    return (
                      <View
                        key={lesson.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          minHeight: 52,
                          // At 320 px with 200 % text the Start button left the
                          // row's link 37 px wide. The link keeps a 44 px hit
                          // area, and the button moves to a second line there.
                          flexWrap: 'wrap',
                        }}
                      >
                        {/* The row is named by the lesson, so it opens the
                            lesson; the button beside it names the verb and
                            starts the run. One label, one job. The number pill
                            sits outside the pressable: the digit is visible
                            text the row's name does not state (WCAG 2.5.3). */}
                        <View
                          aria-hidden
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: radii.pill,
                            backgroundColor: completed ? colors.successSoft : fills.tile,
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <AppText variant="caption" tone={completed ? 'success' : 'muted'}>
                            {completed ? '✓' : lesson.index}
                          </AppText>
                        </View>
                        <HapticPressable
                          intent="none"
                          onPress={() => pushOnce(router, `/lesson/${lesson.id}`)}
                          accessibilityRole="button"
                          accessibilityLabel={`Open ${lesson.name} Words ${lesson.range} · ${introduced}/${lesson.wordIds.length} started`}
                          style={({ pressed }) => ({
                            flex: 1,
                            minWidth: 44,
                            minHeight: 52,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 12,
                            paddingVertical: 6,
                            opacity: pressed ? 0.9 : 1,
                          })}
                        >
                          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                            <AppText variant="body" weight="medium">
                              {lesson.name}
                              {' '}
                            </AppText>
                            <AppText variant="caption" tone="tertiary">
                              Words {lesson.range} · {introduced}/{lesson.wordIds.length} started
                            </AppText>
                          </View>
                        </HapticPressable>
                        <Button
                          label={completed ? 'Practise' : 'Start'}
                          size="md"
                          variant={completed ? 'outline' : 'secondary'}
                          onPress={() => beginLesson(lesson.id)}
                        />
                      </View>
                    );
                  })}
                </View>
              </Pane>
            );
          })}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {previous ? (
            <Button
              label={`← ${previous.code}`}
              variant="secondary"
              size="md"
              onPress={() => pushOnce(router, `/level/${previous.code}`)}
            />
          ) : null}
          {following ? (
            <Button
              label={`${following.code} →`}
              variant="secondary"
              size="md"
              onPress={() => pushOnce(router, `/level/${following.code}`)}
            />
          ) : null}
        </View>
        <AppText variant="caption" tone="tertiary">
          {count(level.words.length)} {level.code} words in the bundled pack. Every level is open.
        </AppText>
      </View>
    </V4Screen>
  );
}
