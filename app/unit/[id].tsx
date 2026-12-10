import { useEffect } from 'react';
import { View } from 'react-native';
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
  LevelBadge,
  Meter,
  Pane,
  SectionTitle,
  Tag,
  V4Screen,
  colors,
  fills,
  radii,
  spacing,
  useSectionGap,
} from '../../components/v4';
import { useResponsive } from '../../hooks/useResponsive';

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

  if (!loaded) {
    return (
      <V4Screen title="Unit" back>
        <AppText variant="body" tone="muted">
          Reading unit…
        </AppText>
      </V4Screen>
    );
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
        <Pane tone="scene" style={{ gap: 10 }}>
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
            <Button label={`Continue · ${next.name}`} onPress={() => pushOnce(router, `/lesson/${next.id}`)} />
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
            <Pane style={{ paddingVertical: 4 }}>
              {unit.lessons.map((lesson) => {
                const seen = lesson.wordIds.filter(
                  (wordId) => state.memory[wordId]?.introducedAt
                ).length;
                const done = Boolean(state.lessons[lesson.id]?.completedAt);
                return (
                  <View
                    key={lesson.id}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}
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
                        flexShrink: 0,
                      }}
                    >
                      <AppText variant="caption" weight="semibold" tone={done ? 'success' : 'muted'}>
                        {done ? '✓' : lesson.index}
                      </AppText>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                      <AppText variant="body" weight="semibold">
                        {lesson.name}
                      </AppText>
                      <AppText variant="caption" tone="tertiary">
                        Words {lesson.range} · {seen}/{lesson.wordIds.length} started
                      </AppText>
                    </View>
                    <Button
                      label={done ? 'Practise' : seen > 0 ? 'Resume' : 'Start'}
                      variant={done ? 'outline' : 'secondary'}
                      size="md"
                      onPress={() => beginLesson(lesson.id)}
                    />
                  </View>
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
