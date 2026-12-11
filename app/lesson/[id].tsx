import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { pushOnce } from '../../services/navigation';
import { SessionConflict, type SessionConflictAction } from '../../components/SessionConflict';
import { getLesson, getLevel } from '../../services/engines/curriculum';
import { entriesByIds } from '../../services/content/vocabulary';
import { count } from '../../services/engines/format';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  LevelBadge,
  Meter,
  Pane,
  Row,
  SectionTitle,
  Tag,
  V4Screen,
  spacing,
  useSectionGap,
} from '../../components/v4';
import { useRouteSkeletonTest } from '../../hooks/useRouteSkeletonTest';
import { useRouteHeroBox } from '../../components/RouteSkeletons';
import { LessonSkeleton } from '../../components/RouteSkeletons';

export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const sectionGap = useSectionGap(18);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const startLesson = useLearningStore((store) => store.startLesson);
  const discard = useLearningStore((store) => store.discard);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const lesson = getLesson(id ?? '');
  const level = lesson ? getLevel(lesson.level) : undefined;

  const skeletonForced = useRouteSkeletonTest();
  const heroBox = useRouteHeroBox('lesson');

  if (!loaded || skeletonForced) {
    return <LessonSkeleton />;
  }

  if (!lesson || !level) {
    return (
      <V4Screen title="Lesson" back>
        <EmptyPanel
          icon="map-trifold"
          title="That lesson does not exist"
          body="Pick a level from Learn to find its lessons."
          action={{ label: 'Go to Learn', onPress: () => pushOnce(router, '/learn') }}
        />
      </V4Screen>
    );
  }

  const words = entriesByIds(lesson.wordIds);
  const introduced = words.filter((word) => state.memory[word.id]?.introducedAt).length;
  const completed = state.lessons[lesson.id]?.completedAt;
  const sessionHere = state.session?.kind === 'lesson' && state.session.lessonId === lesson.id;

  const launch = () => {
    if (startLesson(lesson.id)) pushOnce(router, '/session');
  };

  const begin = () => {
    if (sessionHere) {
      pushOnce(router, '/session');
      return;
    }
    if (state.session) {
      setConflict(true);
      return;
    }
    launch();
  };

  const resolveConflict = (action: SessionConflictAction) => {
    setConflict(false);
    if (action === 'resume') pushOnce(router, '/session');
    else if (action === 'start') {
      discard();
      launch();
    } else if (action === 'discard') discard();
  };

  return (
    <V4Screen title={`${level.code} · ${lesson.name}`} back>
      <View style={{ paddingTop: 8, gap: sectionGap }}>
        {conflict && state.session ? (
          <SessionConflict session={state.session} onAction={resolveConflict} startLabel="Start this lesson" />
        ) : null}
        <Pane tone="scene" testID="route-hero" style={{ gap: 12, minHeight: heroBox }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Eyebrow>
              {lesson.unitId.replace('u-', '').toUpperCase()} · words {lesson.range}
            </Eyebrow>
            <LevelBadge code={lesson.level} />
          </View>
          <AppText variant="title" headingLevel={2}>
            {lesson.name}
          </AppText>
          <AppText variant="bodySm" tone="muted">
            {words.length} words. Each one is introduced, then recalled twice — once from English
            and once back into English. Display alone never counts.
          </AppText>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Tag>
              {introduced}/{words.length} started
            </Tag>
            <Tag>{words.length * 2} steps</Tag>
            <Tag>~{Math.max(3, Math.round((words.length * 2 * 9) / 60))} min</Tag>
            {completed ? <Tag tone="success">Completed</Tag> : null}
            {sessionHere ? <Tag tone="accent">In progress</Tag> : null}
          </View>
          <Meter value={introduced / Math.max(1, words.length)} label="Lesson progress" />
          <Button
            label={sessionHere ? 'Resume session' : completed ? 'Practise this lesson again' : 'Start lesson'}
            onPress={begin}
          />
        </Pane>

        <View style={{ gap: 2 }}>
          <SectionTitle
            meta={
              <Button
                label="Dictionary"
                variant="text"
                size="md"
                onPress={() => pushOnce(router, '/dictionary')}
              />
            }
          >
            Words in this lesson
          </SectionTitle>
          {words.map((word) => {
            const memory = state.memory[word.id];
            return (
              <Row
                key={word.id}
                title={word.en}
                subtitle={word.fa}
                onPress={() => pushOnce(router, `/word/${word.id}`)}
                right={
                  <Tag tone={memory?.introducedAt ? 'quiet' : 'accent'}>
                    {memory?.introducedAt ? 'Seen' : 'New'}
                  </Tag>
                }
              />
            );
          })}
        </View>

        <AppText variant="caption" tone="tertiary">
          {count(words.length)} words in this lesson · {count(level.words.length)} in {level.code}.
        </AppText>
      </View>
    </V4Screen>
  );
}
