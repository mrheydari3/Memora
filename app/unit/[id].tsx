import { useEffect } from 'react';
import { Animated, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { pushOnce } from '../../services/navigation';
import { LEVELS } from '../../services/engines/curriculum';
import { entriesByIds } from '../../services/content/vocabulary';
import { count } from '../../services/engines/format';
import { pickNextLesson } from '../../services/engines/session';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  Icon,
  LevelBadge,
  Meter,
  Pane,
  SectionTitle,
  Tag,
  V4Screen,
  colors,
  fills,
  iconSize,
  radii,
  spacing,
  useSectionGap,
} from '../../components/v4';
import { useResponsive } from '../../hooks/useResponsive';
import { usePressFeedback } from '../../motion';
import { HapticPressable } from '../../components/haptics/HapticPressable';
import { useRouteSkeletonTest } from '../../hooks/useRouteSkeletonTest';
import { useRouteHeroBox } from '../../components/RouteSkeletons';
import { UnitSkeleton } from '../../components/RouteSkeletons';

export default function UnitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const sectionGap = useSectionGap(18);
  const { mobile } = useResponsive();
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const startLesson = useLearningStore((store) => store.startLesson);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const level = LEVELS.find((entry) => entry.units.some((unit) => unit.id === id));
  const unit = level?.units.find((entry) => entry.id === id);

  const skeletonForced = useRouteSkeletonTest();
  const heroBox = useRouteHeroBox('unit');

  if (!loaded || skeletonForced) {
    return <UnitSkeleton />;
  }

  if (!level || !unit) {
    return (
      <V4Screen title="Unit" back>
        <EmptyPanel
          icon="map-trifold"
          title="That unit does not exist"
          body="Pick a level from Learn to see its units."
          action={{ label: 'Go to Learn', onPress: () => pushOnce(router, '/learn') }}
        />
      </V4Screen>
    );
  }

  const words = entriesByIds(unit.lessons.flatMap((lesson) => lesson.wordIds));
  const introduced = words.filter((word) => state.memory[word.id]?.introducedAt).length;
  const nextId = pickNextLesson(state, level.code);
  const next = nextId ? unit.lessons.find((lesson) => lesson.id === nextId) : null;
  const completed = unit.lessons.filter((lesson) => state.lessons[lesson.id]?.completedAt).length;

  // Same contract as the level page: a button that says "Start lesson" starts
  // one, and an open session is resumed instead of blocking the press.
  const beginLesson = (lessonId: string) => {
    if (state.session) {
      pushOnce(router, '/session');
      return;
    }
    if (startLesson(lessonId)) pushOnce(router, '/session');
    else pushOnce(router, `/lesson/${lessonId}`);
  };

  return (
    <V4Screen title={`${level.code} · ${unit.name}`} back>
      <View style={{ paddingTop: 8, gap: sectionGap }}>
        <Pane tone="scene" testID="route-hero" style={{ gap: 10, minHeight: heroBox }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Eyebrow>{unit.range}</Eyebrow>
            <LevelBadge code={level.code} />
          </View>
          <AppText variant="title" headingLevel={2}>
            {unit.name}
          </AppText>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Tag>{count(words.length)} words</Tag>
            <Tag>{count(introduced)} started</Tag>
            <Tag tone={completed === unit.lessons.length ? 'success' : 'quiet'}>
              {completed}/{unit.lessons.length} lessons
            </Tag>
          </View>
          <Meter value={introduced / Math.max(1, words.length)} label="Unit progress" />
          {next ? (
            <Button label={`Continue · ${next.name}`} onPress={() => beginLesson(next.id)} />
          ) : null}
        </Pane>

        {/*
         * A phone gets one pane of lesson rows, the same shape Learn and the
         * level page draw: a number pill, the name and its count, and a small
         * action. A lesson used to be its own card with a full-width button, so
         * one unit looked like four pages stacked instead of one list. The wide
         * layout keeps those cards, which this release does not redesign.
         */}
        <View style={{ gap: 6 }}>
          <SectionTitle meta={`${unit.lessons.length} lessons`}>Lessons</SectionTitle>
          {mobile ? (
            <Pane style={{ paddingVertical: 4, gap: 2 }}>
              {unit.lessons.map((lesson) => {
                const seen = lesson.wordIds.filter(
                  (wordId) => state.memory[wordId]?.introducedAt
                ).length;
                const done = Boolean(state.lessons[lesson.id]?.completedAt);
                return (
                  <LessonRow
                    key={lesson.id}
                    index={lesson.index}
                    name={lesson.name}
                    range={lesson.range}
                    seen={seen}
                    total={lesson.wordIds.length}
                    done={done}
                    /* A row named by a lesson opens the lesson. The hero above
                       is the control that starts a run (5.0 rule 2). */
                    onPress={() => pushOnce(router, `/lesson/${lesson.id}`)}
                  />
                );
              })}
            </Pane>
          ) : (
            unit.lessons.map((lesson) => {
              const seen = lesson.wordIds.filter(
                (wordId) => state.memory[wordId]?.introducedAt
              ).length;
              const done = Boolean(state.lessons[lesson.id]?.completedAt);
              return (
                <Pane key={lesson.id} style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText variant="body" weight="semibold">
                        {lesson.name}
                      </AppText>
                      <AppText variant="caption" tone="tertiary">
                        Words {lesson.range} · {seen}/{lesson.wordIds.length} started
                      </AppText>
                    </View>
                    <View
                      aria-hidden
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: radii.pill,
                        backgroundColor: done ? colors.successSoft : fills.tile,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <AppText variant="caption" tone={done ? 'success' : 'muted'}>
                        {done ? '✓' : lesson.index}
                      </AppText>
                    </View>
                  </View>
                  <Button
                    label={done ? 'Practise this lesson' : seen > 0 ? 'Resume lesson' : 'Start lesson'}
                    variant={done ? 'outline' : 'primary'}
                    size="md"
                    onPress={() => beginLesson(lesson.id)}
                  />
                </Pane>
              );
            })
          )}
        </View>
      </View>
    </V4Screen>
  );
}

/**
 * One lesson on the unit page, at phone width.
 *
 * It used to be a row with a wide labelled button beside it. At 320 and 390 the
 * button took two fifths of the width, so the meta line wrapped and the rows ran
 * together. The row itself is now the control — the same shape Learn draws — and
 * the trailing chevron says it opens something. The press still starts the
 * lesson directly, which is what the button did.
 */
function LessonRow({
  index,
  name,
  range,
  seen,
  total,
  done,
  onPress,
}: {
  index: number;
  name: string;
  range: string;
  seen: number;
  total: number;
  done: boolean;
  onPress: () => void;
}) {
  const press = usePressFeedback({ scale: 0.99 });
  // A screen reader must hear the action, not only the two lines it sees. The
  // label keeps both visible runs word for word, so WCAG 2.5.3 (label in name)
  // still holds; the status pill therefore sits outside the pressable, where its
  // glyph cannot break the match. The row opens the lesson, so the action is
  // "Open": no row on this page starts a session any more.
  const action = 'Open this lesson';
  return (
    <Animated.View style={press.style}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View
          aria-hidden
          style={{
            width: 28,
            height: 28,
            borderRadius: radii.pill,
            backgroundColor: done ? colors.successSoft : fills.tile,
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <AppText variant="caption" weight="semibold" tone={done ? 'success' : 'muted'}>
            {done ? '✓' : index}
          </AppText>
        </View>
        <HapticPressable
          intent="none"
          onPress={onPress}
          onPressIn={press.onPressIn}
          onPressOut={press.onPressOut}
          accessibilityRole="button"
          // The space the name line ends with keeps the two visible runs apart in
          // the DOM, so the sentence here can hold them whole (WCAG 2.5.3).
          accessibilityLabel={`${action} · ${name} Words ${range} · ${seen}/${total} started`}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            minHeight: 56,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingVertical: 8,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <AppText variant="body" weight="semibold">
              {name}
              {' '}
            </AppText>
            <AppText variant="caption" tone="tertiary">
              Words {range} · {seen}/{total} started
            </AppText>
          </View>
          <Icon name="caret-right" size={iconSize.md} color={colors.outline} />
        </HapticPressable>
      </View>
    </Animated.View>
  );
}
