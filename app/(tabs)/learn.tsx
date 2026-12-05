import { useEffect, useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { pushOnce } from '../../services/navigation';
import {
  CURRICULUM_TOTALS,
  LEVELS,
  getLesson,
  getLevel,
  toneForLevel,
} from '../../services/engines/curriculum';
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
  Tag,
  V4Screen,
  colors,
  fills,
  useWide,
} from '../../components/v4';

export default function LearnScreen() {
  const router = useRouter();
  const wide = useWide();
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const current = getLevel(state.prefs.level) ?? LEVELS[0];
  const progress = levelProgress(state, current.code);
  const nextId = pickNextLesson(state, current.code);
  const next = nextId ? getLesson(nextId) : null;
  const due = useMemo(() => new Set(reviewQueue(state, now)), [state, now]);
  const levelComplete = progress.lessons > 0 && progress.completedLessons === progress.lessons;

  return (
    <V4Screen
      title="Learn"
      tabClearance
      actions={
        <HeaderIcon
          icon="search"
          label="Open dictionary"
          onPress={() => pushOnce(router, '/dictionary')}
        />
      }
    >
      <View style={{ paddingTop: 8, gap: 24 }}>
        <Pane tone="scene" style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Eyebrow>Your path</Eyebrow>
            <LevelBadge code={current.code} />
          </View>
          <View style={{ gap: 4 }}>
            <AppText variant="headline" headingLevel={1} style={{ letterSpacing: -0.3 }}>
              {current.code} · {current.name}
            </AppText>
            <AppText variant="bodySm" tone="muted">
              {current.blurb}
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
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Tag>
              {count(progress.introduced)} of {count(progress.total)} words
            </Tag>
            <Tag>
              {progress.completedLessons} of {progress.lessons} lessons
            </Tag>
            {progress.due > 0 ? <Tag tone="accent">{progress.due} due</Tag> : null}
            {levelComplete ? <Tag tone="success">Level complete</Tag> : null}
          </View>
          {next ? (
            <Button
              label={
                levelComplete
                  ? `Revisit · ${next.name}`
                  : progress.completedLessons === 0
                    ? `Start · ${next.name}`
                    : `Continue · ${next.name}`
              }
              onPress={() => pushOnce(router, `/lesson/${next.id}`)}
            />
          ) : (
            <Button
              label="Open Practice"
              variant="secondary"
              onPress={() => pushOnce(router, '/practice')}
            />
          )}
        </Pane>

        <View style={{ gap: 12 }}>
          <SectionTitle meta="Open any level">Levels</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {LEVELS.map((level) => {
              const stats = levelProgress(state, level.code);
              const isCurrent = level.code === current.code;
              return (
                <Pressable
                  key={level.code}
                  onPress={() => pushOnce(router, `/level/${level.code}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`${level.code} ${level.name}, ${count(stats.introduced)} of ${count(stats.total)} words`}
                  style={({ pressed }) => ({
                    flexGrow: 1,
                    flexBasis: 260,
                    flexShrink: 0,
                    maxWidth: wide ? '48%' : '48%',
                    minWidth: 0,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                                      <Pane
                    style={{
                      gap: 10,
                      minHeight: 176,
                      height: '100%',
                      borderWidth: isCurrent ? 1 : 0,
                      borderColor: colors.primary,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <LevelBadge code={level.code} />
                      {isCurrent ? <Tag tone="accent">Current</Tag> : null}
                    </View>
                    <View style={{ gap: 2 }}>
                      <AppText variant="bodyLg" weight="semibold">
                        {level.name}
                      </AppText>
                      <AppText variant="bodySm" tone="muted" numberOfLines={2}>
                        {level.blurb}
                      </AppText>
                    </View>
                    <View style={{ gap: 6 }}>
                      <Meter value={stats.coverage} label={`${level.code} coverage`} />
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <AppText variant="caption" tone="tertiary">
                          {count(stats.introduced)} / {count(stats.total)} words
                        </AppText>
                        <AppText variant="caption" tone="tertiary">
                          {percent(stats.coverage)}
                        </AppText>
                      </View>
                    </View>
                  </Pane>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <SectionTitle
            meta={
              <Pressable onPress={() => pushOnce(router, `/level/${current.code}`)}>
                <AppText variant="bodySm" tone="accent">
                  Open level
                </AppText>
              </Pressable>
            }
          >
            {current.code} units
          </SectionTitle>
          {current.units.map((unit) => {
            const done = unit.lessons.filter((lesson) => state.lessons[lesson.id]?.completedAt).length;
            const unitDue = unit.lessons.reduce(
              (sum, lesson) => sum + lesson.wordIds.filter((id) => due.has(id)).length,
              0
            );
            return (
              <Pane key={unit.id} style={{ gap: 8 }}>
                <Pressable
                  onPress={() => pushOnce(router, `/unit/${unit.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`${unit.name}, ${done} of ${unit.lessons.length} lessons complete`}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, minHeight: 44, alignItems: 'center' }}
                >
                  <View style={{ gap: 2 }}>
                    <AppText variant="body" weight="semibold">
                      {unit.name}
                    </AppText>
                    <AppText variant="caption" tone="tertiary">
                      {unit.range} · {done}/{unit.lessons.length} complete
                    </AppText>
                  </View>
                  {unitDue > 0 ? <Tag tone="accent">{unitDue} due</Tag> : null}
                </Pressable>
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
          Lessons are sequential because the bundled pack has no verified topic labels.
        </AppText>
      </View>
    </V4Screen>
  );
}

function LessonRow({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const lesson = getLesson(lessonId);
  const state = useLearningStore((store) => store.state);
  if (!lesson) return null;
  const introduced = lesson.wordIds.filter((id) => state.memory[id]?.introducedAt).length;
  const done = Boolean(state.lessons[lesson.id]?.completedAt);
  return (
    <Pressable
      onPress={() => pushOnce(router, `/lesson/${lesson.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${lesson.name}, words ${lesson.range}, ${introduced} of ${lesson.wordIds.length} introduced${done ? ', completed' : ''}`}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          backgroundColor: done ? 'rgba(95, 211, 154, 0.14)' : fills.tile,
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
          Words {lesson.range} · {introduced}/{lesson.wordIds.length} introduced
        </AppText>
      </View>
      <Tag tone={done ? 'success' : 'quiet'}>{done ? 'Done' : `${introduced}/${lesson.wordIds.length}`}</Tag>
    </Pressable>
  );
}
