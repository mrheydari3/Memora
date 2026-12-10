import { useEffect, useMemo } from 'react';
import { Animated, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useTextScale } from '../../hooks/useTextScale';
import { useResponsive } from '../../hooks/useResponsive';
import { useToday } from '../../hooks/useToday';
import { usePressFeedback } from '../../motion';
import { HapticPressable } from '../../components/haptics/HapticPressable';
import { pushOnce } from '../../services/navigation';
import { CURRICULUM_TOTALS, LEVELS, getLesson, getLevel } from '../../services/engines/curriculum';
import { count, percent } from '../../services/engines/format';
import { pickNextLesson, reviewQueue } from '../../services/engines/session';
import { levelProgress } from '../../services/engines/stats';
import {
  AppText,
  Button,
  Eyebrow,
  HeaderIcon,
  LevelBadge,
  Meter,
  Pane,
  ProgressRail,
  SectionTitle,
  SkeletonBlock,
  SkeletonGroup,
  SkeletonText,
  Tag,
  V4Screen,
  colors,
  fills,
  radii,
  spacing,
} from '../../components/v4';

/**
 * Learn — one path, one active level, one row per level.
 *
 * The level used to be a card of five stacked facts and every level below it
 * printed its coverage three times (meter, "40 / 929 words", "4%").
 * A level is now a row: its code, its name, one number, one hairline meter. The
 * active level is marked once, by the row's own fill and the word "Current"; the
 * hero above no longer repeats its stats as three chips.
 *
 * Unit and lesson rows keep exactly one count each. Level, unit and lesson still
 * name themselves, and every level, unit and lesson stays reachable.
 */
export default function LearnScreen() {
  const { largeText } = useTextScale();
  const router = useRouter();
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const startLesson = useLearningStore((store) => store.startLesson);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const { mobile } = useResponsive();
  const current = getLevel(state.prefs.level) ?? LEVELS[0];
  const progress = levelProgress(state, current.code);
  const nextId = pickNextLesson(state, current.code);
  const next = nextId ? getLesson(nextId) : null;
  const due = useMemo(() => new Set(reviewQueue(state, now)), [state, now]);
  const levelComplete = progress.lessons > 0 && progress.completedLessons === progress.lessons;

  /**
   * Start the next lesson in one press.
   *
   * The hero used to open the lesson page, which then asked "Start lesson"
   * again. It now starts the session, the way Today's hero does, and a session
   * that is already open is resumed rather than silently declined.
   */
  const beginNext = () => {
    if (!next) return;
    if (state.session) {
      pushOnce(router, '/session');
      return;
    }
    if (startLesson(next.id)) pushOnce(router, '/session');
    else pushOnce(router, `/lesson/${next.id}`);
  };

  if (!loaded) {
    return (
      <V4Screen
        title="Learn"
        tabClearance
        actions={
          <SkeletonGroup label="Loading Learn actions">
            <SkeletonBlock width={44} height={44} radius={22} />
          </SkeletonGroup>
        }
      >
        <LearnSkeleton />
      </V4Screen>
    );
  }

  return (
    <V4Screen
      title="Learn"
      tabClearance
      actions={
        <HeaderIcon
          icon="magnifying-glass"
          label="Open dictionary"
          onPress={() => pushOnce(router, '/dictionary')}
        />
      }
    >
      <View style={{ paddingTop: 8, gap: spacing.section }}>
        <Pane tone="scene" style={{ gap: spacing.tight }}>
          {/* On a phone the level is named once, by the heading: the badge that
              also read "A1" above it was the third copy of one fact. The wide
              layout keeps the badge it shipped with. */}
          {mobile ? (
            <Eyebrow>Your path</Eyebrow>
          ) : (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Eyebrow>Your path</Eyebrow>
              <LevelBadge code={current.code} />
            </View>
          )}
          <View style={{ gap: 4 }}>
            <AppText variant="headline" headingLevel={2} style={{ letterSpacing: -0.3 }}>
              {current.code} · {current.name}
            </AppText>
            <AppText variant="bodySm" tone="muted">
              {current.blurb}
            </AppText>
          </View>
          <ProgressRail
            label={`Level progress: ${count(progress.mastered)} mastered, ${count(Math.max(0, progress.introduced - progress.mastered))} learning, ${count(Math.max(0, progress.total - progress.introduced))} not started`}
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
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <AppText variant="bodySm" tone="muted">
              {count(progress.introduced)} of {count(progress.total)} words started ·{' '}
              {progress.completedLessons} of {progress.lessons} lessons done
            </AppText>
            {progress.due > 0 ? <Tag tone="accent">{progress.due} to review</Tag> : null}
            {levelComplete ? <Tag tone="success">Level complete</Tag> : null}
          </View>
          {next ? (
            <Button
              label={
                state.session
                  ? 'Resume session'
                  : levelComplete
                    ? `Revisit · ${next.name}`
                    : progress.completedLessons === 0
                      ? `Start · ${next.name}`
                      : `Continue · ${next.name}`
              }
              onPress={beginNext}
            />
          ) : (
            <Button
              label="Open Practice"
              variant="secondary"
              onPress={() => pushOnce(router, '/practice')}
            />
          )}
        </Pane>

        <View style={{ gap: spacing.tight }}>
          {/* "Open any level" is the wide layout's own line; the phone states the
              size of the list instead, which is the fact a new reader needs. */}
          <SectionTitle meta={mobile ? `${LEVELS.length} levels` : 'Open any level'}>
            Levels
          </SectionTitle>
          <Pane style={{ paddingVertical: 4 }}>
            {LEVELS.map((level) => (
              <LevelRow
                key={level.code}
                code={level.code}
                name={level.name}
                coverage={levelProgress(state, level.code).coverage}
                current={level.code === current.code}
                onPress={() => pushOnce(router, `/level/${level.code}`)}
              />
            ))}
          </Pane>
        </View>

        <View style={{ gap: 10 }}>
          <SectionTitle meta={`${current.units.length} units`}>{current.code} units</SectionTitle>
          {current.units.map((unit) => {
            const done = unit.lessons.filter((lesson) => state.lessons[lesson.id]?.completedAt).length;
            const unitDue = unit.lessons.reduce(
              (sum, lesson) => sum + lesson.wordIds.filter((id) => due.has(id)).length,
              0
            );
            return (
              <Pane key={unit.id} style={{ gap: 8 }}>
                {/*
                 * Named by its content (name, range, completion). The old label
                 * restated two of those and omitted the rest, which axe read as
                 * a name that contradicted the pixels (2.5.3).
                 */}
                <UnitHeader
                  name={unit.name}
                  meta={`${unit.range} · ${done}/${unit.lessons.length} lessons done`}
                  due={unitDue}
                  stacked={largeText}
                  onPress={() => pushOnce(router, `/unit/${unit.id}`)}
                />
                <View style={{ gap: 2 }}>
                  {unit.lessons.map((lesson) => (
                    <LessonRow key={lesson.id} lessonId={lesson.id} />
                  ))}
                </View>
              </Pane>
            );
          })}
        </View>

        <AppText variant="caption" tone="tertiary">
          A1–C1 · {count(CURRICULUM_TOTALS.full)} words in {count(CURRICULUM_TOTALS.lessons)} lessons.
        </AppText>
      </View>
    </V4Screen>
  );
}

/**
 * One lesson. The fraction appears once, in the meta line under the name; the
 * row used to print it a second time in a tag on the right. Completion is the
 * tick in the number pill, and it is also in the accessible name.
 */
function LessonRow({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const lesson = getLesson(lessonId);
  const state = useLearningStore((store) => store.state);
  // The same damped settle as every other control: these rows used to jump
  // straight to 80% opacity, which reads as a flicker rather than a press.
  const press = usePressFeedback({ scale: 0.99 });
  if (!lesson) return null;
  const introduced = lesson.wordIds.filter((id) => state.memory[id]?.introducedAt).length;
  const done = Boolean(state.lessons[lesson.id]?.completedAt);
  return (
    <Animated.View style={press.style}>
    <HapticPressable
      intent="none"
      onPress={() => pushOnce(router, `/lesson/${lesson.id}`)}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      /* Named by the visible row: its name, its range and its count. */
      style={({ pressed }) => ({
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <View
        aria-hidden
        style={{
          width: 28,
          height: 28,
          borderRadius: radii.pill,
          backgroundColor: done ? colors.successSoft : fills.tile,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <AppText variant="caption" weight="semibold" tone={done ? 'success' : 'muted'}>
          {done ? '✓' : lesson.index}
        </AppText>
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <AppText variant="body" weight="semibold">
          {lesson.name}
        </AppText>
        <AppText variant="caption" tone="tertiary">
          Words {lesson.range} · {introduced} of {lesson.wordIds.length} started
        </AppText>
      </View>
    </HapticPressable>
    </Animated.View>
  );
}

/**
 * The unit heading inside its pane: name, range, completion and any due tag.
 *
 * It is the same press behaviour as a row — the shared spring and opacity, not
 * a hand-written `pressed` style — because it is the door to the unit page.
 */
function UnitHeader({
  name,
  meta,
  due,
  stacked,
  onPress,
}: {
  name: string;
  meta: string;
  due: number;
  stacked: boolean;
  onPress: () => void;
}) {
  const press = usePressFeedback({ scale: 0.995 });
  return (
    <Animated.View style={press.style}>
      <HapticPressable
        intent="none"
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        style={({ pressed }) => ({
          flexDirection: stacked ? 'column' : 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 8,
          minHeight: 44,
          alignItems: stacked ? 'flex-start' : 'center',
          opacity: pressed ? 0.9 : 1,
        })}
      >
        <View style={{ gap: 2, flex: 1, minWidth: 0 }}>
          <AppText variant="body" weight="semibold">
            {name}
          </AppText>
          <AppText variant="caption" tone="tertiary">
            {meta}
          </AppText>
        </View>
        {due > 0 ? <Tag tone="accent">{due} to review</Tag> : null}
      </HapticPressable>
    </Animated.View>
  );
}

/**
 * One level row: code, name, coverage, one hairline meter.
 *
 * It answers a tap with the shared press layer rather than its own opacity
 * change, so a level row, a lesson row and a word row all settle the same way.
 */
function LevelRow({
  code,
  name,
  coverage,
  current,
  onPress,
}: {
  code: (typeof LEVELS)[number]['code'];
  name: string;
  coverage: number;
  current: boolean;
  onPress: () => void;
}) {
  const { mobile } = useResponsive();
  const press = usePressFeedback({ scale: 0.99 });
  return (
    <Animated.View style={press.style}>
      <HapticPressable
        intent="none"
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        /* The row's code, name and coverage are its name. The phone tightens the
           row; the wide layout keeps the 64px it shipped with. */
        style={({ pressed }) => ({
          minHeight: mobile ? 56 : 64,
          paddingVertical: 10,
          gap: 8,
          opacity: pressed ? 0.9 : 1,
        })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <LevelBadge code={code} />
          <AppText variant="body" weight="semibold" style={{ flex: 1, minWidth: 0 }}>
            {name}
          </AppText>
          {current ? <Tag tone="accent">Your level</Tag> : null}
          <AppText variant="caption" tone="tertiary">
            {percent(coverage, coverage > 0 && coverage < 0.1 ? 1 : 0)}
          </AppText>
        </View>
        <Meter value={coverage} label={`${code} coverage`} height={4} />
      </HapticPressable>
    </Animated.View>
  );
}

function LearnSkeleton() {
  const { width } = useWindowDimensions();
  return (
    <View style={{ paddingTop: 8, gap: spacing.section }}>
      <SkeletonGroup label="Loading Learn" gap={spacing.section}>
        <Pane tone="scene" style={{ gap: spacing.tight }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <SkeletonBlock width={80} height={14} radius={5} />
            <SkeletonBlock width={40} height={26} radius={9} />
          </View>
          <View style={{ gap: 6 }}>
            <SkeletonBlock width={142} height={28} radius={8} />
            <SkeletonText lines={width < 360 ? 2 : 1} lineHeight={16} gap={5} lastLineWidth="66%" />
          </View>
          <SkeletonBlock height={10} radius={999} />
          <SkeletonBlock width="72%" height={14} radius={6} />
          <SkeletonBlock height={52} radius={14} />
        </Pane>

        <View style={{ gap: spacing.tight }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <SkeletonBlock width={72} height={22} radius={7} />
            <SkeletonBlock width={84} height={12} radius={5} />
          </View>
          <Pane style={{ paddingVertical: 4, gap: 0 }}>
            {[0, 1, 2, 3, 4].map((row) => (
              <View key={row} style={{ minHeight: 64, paddingVertical: 10, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <SkeletonBlock width={36} height={24} radius={9} />
                  <SkeletonBlock width="38%" height={16} radius={6} />
                </View>
                <SkeletonBlock height={4} radius={999} />
              </View>
            ))}
          </Pane>
        </View>

        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <SkeletonBlock width={92} height={22} radius={7} />
            <SkeletonBlock width={64} height={12} radius={5} />
          </View>
          {[0, 1].map((unit) => (
            <Pane key={unit} style={{ gap: 8, minHeight: 300 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <View style={{ gap: 7 }}>
                  <SkeletonBlock width={62} height={16} radius={6} />
                  <SkeletonBlock width={148} height={12} radius={4} />
                </View>
                <SkeletonBlock width={44} height={22} radius={999} />
              </View>
              <View style={{ gap: 2 }}>
                {[0, 1, 2, 3].map((lesson) => (
                  <View
                    key={lesson}
                    style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  >
                    <SkeletonBlock width={28} height={28} radius={14} />
                    <View style={{ flex: 1, gap: 5 }}>
                      <SkeletonBlock width="46%" height={12} radius={6} />
                      <SkeletonBlock width="62%" height={9} radius={4} />
                    </View>
                  </View>
                ))}
              </View>
            </Pane>
          ))}
        </View>

        <SkeletonText lines={2} lineHeight={9} />
      </SkeletonGroup>
    </View>
  );
}
