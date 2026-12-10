import { useEffect, useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { pushOnce } from '../../services/navigation';
import { CURRICULUM_TOTALS, LEVELS, getLesson, levelIndex } from '../../services/engines/curriculum';
import { entriesByIds, findEntry } from '../../services/content/vocabulary';
import { useContentPrefetch } from '../../services/content/useContentPrefetch';
import { count, greeting } from '../../services/engines/format';
import { recommend } from '../../services/engines/recommendation';
import { masteryOf } from '../../services/memory-engin/projections';
import { nextLessonId, pickNextLesson, reviewQueue, weakWordIds } from '../../services/engines/session';
import { goalCopy, levelProgress, overview } from '../../services/engines/stats';
import {
  AppText,
  AudioButton,
  Button,
  Eyebrow,
  HeaderIcon,
  Icon,
  Meter,
  Pane,
  ProgressRail,
  Row,
  SavedButton,
  SearchEntry,
  SectionTitle,
  SkeletonBlock,
  SkeletonGroup,
  SkeletonText,
  Tag,
  TwoColumn,
  V4Screen,
  WordRow,
  colors,
  fills,
  iconSize,
  radii,
  spacing,
  useWide,
} from '../../components/v4';
import { MiniBarChart } from '../../components/MiniBarChart';

/**
 * Home — one starting point, not a dashboard.
 *
 * The recommendation owns the top of the page: one figure or one title, one
 * sentence that says why, one action. The memory rail stays as a quiet picture
 * of the level; its numbers are no longer repeated as a legend underneath,
 * because the same three counts were printed twice in one card.
 *
 * Everything below is grouped by what a learner does next: today's goal as one
 * block of text and one meter, the next lesson as a row, then the secondary
 * material (word of the day, the week, the queue) under its own headings. The
 * curriculum totals left this screen: they belong to Learn, and the desktop rail
 * already states them.
 */
export default function HomeScreen() {
  const router = useRouter();
  const wide = useWide();
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const loadError = useLearningStore((store) => store.loadError);
  const load = useLearningStore((store) => store.load);
  const startLesson = useLearningStore((store) => store.startLesson);
  const startReview = useLearningStore((store) => store.startReview);
  const startPractice = useLearningStore((store) => store.startPractice);
  const toggleBookmark = useLearningStore((store) => store.toggleBookmark);
  const [speechError, setSpeechError] = useState<string | null>(null);
  // Fill the on-device card store from the CDN once this screen is idle and no
  // session is running. Nothing renders from it here; the session path is the
  // reader, and a device that never gets this leaves the bundle as the answer.
  useContentPrefetch();

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const goal = useMemo(() => goalCopy(view), [view]);
  const rec = recommend(state, view);
  const level = LEVELS.find((entry) => entry.code === state.prefs.level) ?? LEVELS[0];
  // The greeting states where the learner actually is, not the level they
  // picked in Settings: an unfinished A1 lesson means A1, whatever `prefs.level`
  // says. The session they are in wins, then the lesson they started last, and
  // only a learner with no history is described by their chosen level.
  const positionLevelCode = (() => {
    const sessionLesson = state.session?.lessonId ? getLesson(state.session.lessonId) : null;
    if (sessionLesson) return sessionLesson.level;
    const latest = Object.values(state.lessons)
      .filter((entry) => entry.startedAt)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())[0];
    return (latest ? getLesson(latest.lessonId)?.level : undefined) ?? state.prefs.level;
  })();
  const positionLevel = LEVELS.find((entry) => entry.code === positionLevelCode) ?? level;
  const progress = levelProgress(state, level.code);
  const lessonId = nextLessonId(state) ?? pickNextLesson(state, state.prefs.level);
  const lesson = lessonId ? getLesson(lessonId) : null;
  const currentLevelIndex = levelIndex(level.code);
  const nextLevel = LEVELS[currentLevelIndex + 1] ?? null;
  const levelDone = progress.lessons > 0 && progress.completedLessons === progress.lessons;

  const wordOfDay = useMemo(() => {
    const day = Math.floor(now.getTime() / 86_400_000);
    const pool = level.words;
    return pool.length > 0 ? pool[day % pool.length] : undefined;
  }, [level, now]);

  const duePreview = useMemo(
    () =>
      reviewQueue(state, now)
        .slice(0, 3)
        .map((id) => findEntry(id))
        .filter((word): word is NonNullable<typeof word> => Boolean(word)),
    [state, now]
  );
  const weak = useMemo(() => entriesByIds(weakWordIds(state, 60)), [state]);

  const begin = () => {
    switch (rec.action) {
      case 'resume':
        pushOnce(router, '/session');
        return;
      case 'review':
        // The queue emptied between render and press: send the learner to the
        // lobby, which says why, instead of doing nothing at all (STAB-031).
        if (startReview()) pushOnce(router, '/session');
        else pushOnce(router, '/review');
        return;
      case 'lesson':
        if (rec.lessonId && startLesson(rec.lessonId)) pushOnce(router, '/session');
        return;
      case 'practice':
        if (startPractice('difficult', state.prefs.level)) pushOnce(router, '/session');
        else pushOnce(router, '/practice');
        return;
      default:
        pushOnce(router, '/practice');
    }
  };

  if (!loaded) {
    return (
      <V4Screen
        brand={!wide}
        title={wide ? 'Home' : undefined}
        maxWidth={980}
        tabClearance
        actions={
          <SkeletonGroup label="Loading Home actions">
            <View style={{ flexDirection: 'row', gap: 2 }}>
              <SkeletonBlock width={44} height={44} radius={22} />
              <SkeletonBlock width={44} height={44} radius={22} />
            </View>
          </SkeletonGroup>
        }
      >
        {loadError ? (
          <View style={{ paddingTop: 24 }}>
            <Pane tone="scene" style={{ minHeight: 160, justifyContent: 'center' }}>
              <AppText variant="body" tone="muted">
                {loadError}
              </AppText>
            </Pane>
          </View>
        ) : (
          <HomeSkeleton />
        )}
      </V4Screen>
    );
  }

  const reviewFigure =
    rec.kind === 'review' || rec.kind === 'overdue' || rec.kind === 'offline-review';
  const lessonIntroduced = lesson
    ? lesson.wordIds.filter((id) => state.memory[id]?.introducedAt).length
    : 0;

  return (
    <V4Screen
      brand={!wide}
      title={wide ? 'Home' : undefined}
      maxWidth={980}
      tabClearance
      actions={
        <>
          <HeaderIcon
            icon="magnifying-glass"
            label="Open dictionary"
            onPress={() => pushOnce(router, '/dictionary')}
          />
          <HeaderIcon
            icon="chart-bar"
            label="Open statistics"
            onPress={() => pushOnce(router, '/statistics')}
          />
        </>
      }
    >
      <View style={{ paddingTop: 8, gap: spacing.section }}>
        {state.simulatedOffline ? (
          <View
            accessibilityRole="alert"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              padding: 12,
              borderRadius: radii.control,
              backgroundColor: colors.warningSoft,
            }}
          >
            <HeaderIcon icon="wifi-slash" label="Offline" onPress={() => {}} />
            <AppText variant="bodySm" tone="warning" style={{ flex: 1 }}>
              Offline. Your curriculum, queue and progress are stored on this device.
            </AppText>
          </View>
        ) : null}

        <AppText variant="bodySm" tone="tertiary">
          {greeting(now)} · {positionLevel.code} {positionLevel.name}
        </AppText>

        <TwoColumn>
          <View style={{ gap: spacing.section }}>
            <Pane tone="scene" style={{ gap: spacing.tight }}>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <Eyebrow>{rec.eyebrow}</Eyebrow>
                {/* One status for the hero: overdue work, in the warning tone.
                    The streak lives once, in Today. */}
                {view.overdue > 0 ? (
                  <Tag tone="warning" icon="calendar-check">
                    {view.overdue} overdue
                  </Tag>
                ) : null}
              </View>

              {reviewFigure ? (
                <View style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                    <AppText
                      variant="display"
                      headingLevel={2}
                      style={{
                        fontSize: wide ? 56 : 44,
                        lineHeight: wide ? 58 : 48,
                        letterSpacing: wide ? -2 : -1.4,
                      }}
                    >
                      {count(view.reviewSessionSize)}
                    </AppText>
                    <AppText variant="headline" tone="muted" style={{ paddingBottom: 7 }}>
                      {view.reviewSessionSize === 1 ? 'word ready' : 'words ready'}
                    </AppText>
                  </View>
                  <AppText variant="body" tone="muted">
                    {rec.meta}
                  </AppText>
                </View>
              ) : (
                <View style={{ gap: 6 }}>
                  <AppText
                    variant="display"
                    headingLevel={2}
                    style={{
                      letterSpacing: -1.2,
                      fontSize: rec.title.length > 24 ? (wide ? 30 : 28) : wide ? 36 : 32,
                    }}
                  >
                    {rec.title}
                  </AppText>
                  <AppText variant="body" tone="muted">
                    {rec.meta}
                  </AppText>
                </View>
              )}

              {/* One picture of the level's memory. The three counts under it
                  used to repeat the same numbers in words; the rail and its
                  accessible label already state them. */}
              <ProgressRail
                label={`Words by memory state: ${count(Math.max(0, view.introduced - view.learning))} in review, ${count(view.learning)} learning, ${count(Math.max(0, level.words.length - view.introduced))} not started`}
                segments={[
                  {
                    value: Math.max(0, view.introduced - view.learning),
                    color: colors.success,
                    label: 'Review',
                  },
                  { value: view.learning, color: colors.warning, label: 'Learning' },
                  {
                    value: Math.max(0, level.words.length - view.introduced),
                    color: fills.track,
                    label: 'Not introduced',
                  },
                ]}
              />

              <Button label={rec.cta} onPress={begin} />
              {/* The recommendation's reason: one line, and the only place it
                  is said. It is why the button says Resume. */}
              <AppText variant="caption" tone="tertiary">
                {rec.reason}
              </AppText>
            </Pane>

            <Pane style={{ gap: spacing.tight }}>
              <SectionTitle>Today</SectionTitle>
              {/* The badge sits on its own line under the heading: beside it, at
                  200% text on a 320px phone, it ran past the page edge. */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <Tag tone={view.goalComplete ? 'success' : 'quiet'} icon={view.goalComplete ? 'check' : 'flame'}>
                  {goal.badge}
                </Tag>
                <AppText variant="caption" tone="tertiary">
                  {view.streak} day streak · longest {view.longestStreak}
                </AppText>
              </View>
              <AppText variant="bodySm" tone="muted">
                {goal.headline}
                {' · '}
                {view.reviewsToday}{' '}
                {view.reviewsToday === 1 ? 'scheduled review' : 'scheduled reviews'}
              </AppText>
              <Meter value={view.newToday / Math.max(1, view.dailyNewGoal)} label="Daily new-word goal" />
              {view.goalComplete ? (
                <AppText variant="caption" tone="tertiary">
                  {goal.hint}
                </AppText>
              ) : null}
            </Pane>

            <View style={{ gap: spacing.tight }}>
              <Eyebrow>{levelDone ? 'Level complete' : 'Continue your path'}</Eyebrow>
              {lesson ? (
                <Pane style={{ gap: 10, paddingVertical: 12 }}>
                  <Row
                    title={lesson.name}
                    subtitle={`Words ${lesson.range} · ${lessonIntroduced} of ${lesson.wordIds.length} introduced`}
                    onPress={() => pushOnce(router, `/lesson/${lesson.id}`)}
                  />
                  <Meter value={lessonIntroduced / Math.max(1, lesson.wordIds.length)} label="Lesson progress" />
                </Pane>
              ) : (
                <>
                  <AppText variant="body" tone="muted">
                    You have completed every {level.code} lesson. Keep the level warm with practice,
                    or move on to the next level.
                  </AppText>
                  <Button
                    label={nextLevel ? `Open ${nextLevel.code}` : 'Practise for fun'}
                    variant="outline"
                    size="md"
                    onPress={() =>
                      pushOnce(router, nextLevel ? `/level/${nextLevel.code}` : '/practice')
                    }
                  />
                </>
              )}
            </View>

            {weak.length > 0 ? (
              <Pressable
                onPress={() => pushOnce(router, '/difficult' as never)}
                accessibilityRole="button"
                style={{
                  minHeight: 48,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: radii.control,
                    backgroundColor: colors.warningSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="warning-circle" size={iconSize.lg} color={colors.warning} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <AppText variant="body" weight="semibold">
                    {weak.length} {weak.length === 1 ? 'word needs' : 'words need'} attention
                  </AppText>
                  <AppText variant="caption" tone="tertiary" numberOfLines={1}>
                    {weak.slice(0, 3).map((word) => word.en).join(' · ')}
                  </AppText>
                </View>
                <AppText variant="bodySm" tone="accent">
                  Review
                </AppText>
              </Pressable>
            ) : null}
          </View>

          <View style={{ gap: spacing.section }}>
            {wordOfDay ? (
              <Pane style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Eyebrow>Word of the day</Eyebrow>
                  <View style={{ flexDirection: 'row', gap: 2 }}>
                    <AudioButton text={wordOfDay.en} backText={wordOfDay.fa} small onError={setSpeechError} />
                    <SavedButton
                      saved={state.bookmarks.includes(wordOfDay.id)}
                      onPress={() => toggleBookmark(wordOfDay.id)}
                    />
                  </View>
                </View>
                {speechError ? (
                  <View
                    accessibilityRole="alert"
                    style={{
                      width: '100%',
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      borderRadius: radii.control,
                      backgroundColor: colors.warningSoft,
                    }}
                  >
                    <AppText variant="caption" tone="warning">
                      {speechError}
                    </AppText>
                  </View>
                ) : null}
                <Pressable
                  onPress={() => pushOnce(router, `/word/${wordOfDay.id}`)}
                  accessibilityRole="button"
                  // Let the word, translation and example name the control: a
                  // synthesized label could not contain every visible run, so
                  // axe saw a label/content mismatch. The hint states the action.
                  accessibilityHint="Opens this word's entry in the dictionary."
                  style={{ minHeight: 44, justifyContent: 'center', gap: 4 }}
                >
                  <AppText variant="title" weight="bold" style={{ letterSpacing: -0.6 }}>
                    {wordOfDay.en}
                  </AppText>
                  <AppText variant="bodyLg" tone="muted" language="fa" style={{ textAlign: 'left' }}>
                    {wordOfDay.fa}
                  </AppText>
                  {wordOfDay.example ? (
                    <AppText variant="bodySm" tone="muted" style={{ marginTop: 6 }}>
                      “{wordOfDay.example}”
                    </AppText>
                  ) : null}
                </Pressable>
              </Pane>
            ) : null}

            <Pane style={{ gap: spacing.tight }}>
              <SectionTitle
                meta={`${view.activity.reduce((sum, day) => sum + day.count, 0)} ${
                  view.activity.reduce((sum, day) => sum + day.count, 0) === 1 ? 'review' : 'reviews'
                }`}
              >
                This week
              </SectionTitle>
              <MiniBarChart
                data={view.activity.map((day, index) => ({
                  value: day.count,
                  label: day.label,
                  highlight: index === view.activity.length - 1,
                }))}
                height={76}
                emptyLabel="No reviews yet — your first session starts the chart."
              />
            </Pane>

            {/* The dictionary is one tap from the app bar and one from here:
                search is the second thing a learner reaches for after the
                recommendation, so it keeps a row of its own. */}
            <SearchEntry
              onPress={() => pushOnce(router, '/dictionary')}
              label={`Search ${count(CURRICULUM_TOTALS.full)} words`}
            />

            {duePreview.length > 0 ? (
              <View style={{ gap: 2 }}>
                <SectionTitle meta={count(view.due)}>Due now</SectionTitle>
                {duePreview.map((word) => (
                  <WordRow
                    key={word.id}
                    word={word}
                    memory={state.memory[word.id]}
                    master={masteryOf(state, word.id).mastered}
                    showStatus={false}
                    onPress={() => pushOnce(router, `/word/${word.id}`)}
                  />
                ))}
              </View>
            ) : null}
          </View>
        </TwoColumn>
      </View>
    </V4Screen>
  );
}

function HomeSkeleton() {
  const { width } = useWindowDimensions();
  const stack = width < 360;
  return (
    <View style={{ paddingTop: 8, gap: spacing.section }}>
      <SkeletonGroup label="Loading Home" gap={spacing.section}>
        <SkeletonBlock width={168} height={20} radius={6} />

        <TwoColumn>
          <View style={{ gap: spacing.section }}>
            <Pane tone="scene" style={{ gap: spacing.tight, minHeight: stack ? 286 : 262 }}>
              <SkeletonBlock width={96} height={14} radius={5} />
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                <SkeletonBlock width={42} height={48} radius={12} />
                <SkeletonBlock width={112} height={18} radius={7} style={{ marginBottom: 6 }} />
              </View>
              <SkeletonBlock width="62%" height={18} radius={6} />
              <SkeletonBlock height={10} radius={999} />
              <SkeletonBlock height={52} radius={14} />
            </Pane>

            <Pane style={{ gap: spacing.tight }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <SkeletonBlock width={72} height={22} radius={7} />
                <SkeletonBlock width={64} height={26} radius={999} />
              </View>
              <SkeletonBlock width="58%" height={14} radius={6} />
              <SkeletonBlock height={8} radius={999} />
              <SkeletonBlock width="46%" height={12} radius={5} />
            </Pane>

            <View style={{ gap: spacing.tight }}>
              <SkeletonBlock width={128} height={12} radius={5} />
              <Pane style={{ gap: 10, paddingVertical: 12 }}>
                <View style={{ minHeight: 48, justifyContent: 'center', gap: 6 }}>
                  <SkeletonBlock width="44%" height={16} radius={6} />
                  <SkeletonBlock width="62%" height={12} radius={5} />
                </View>
                <SkeletonBlock height={8} radius={999} />
              </Pane>
            </View>
          </View>

          <View style={{ gap: spacing.section }}>
            <Pane style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <SkeletonBlock width={98} height={12} radius={5} />
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <SkeletonBlock width={32} height={32} radius={999} />
                  <SkeletonBlock width={32} height={32} radius={999} />
                </View>
              </View>
              <SkeletonBlock width={86} height={32} radius={8} />
              <SkeletonBlock width={64} height={28} radius={6} />
              <SkeletonBlock width="92%" height={20} radius={5} />
            </Pane>

            <Pane style={{ gap: spacing.tight }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <SkeletonBlock width={88} height={22} radius={7} />
                <SkeletonBlock width={56} height={12} radius={5} />
              </View>
              <View style={{ height: 76, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                {[52, 68, 58, 82, 64, 74, 54].map((height, index) => (
                  <SkeletonBlock key={index} height={height} radius={4} style={{ flex: 1 }} />
                ))}
              </View>
            </Pane>

            <View style={{ gap: 2 }}>
              <SkeletonBlock width={64} height={22} radius={7} style={{ marginBottom: 8 }} />
              {[0, 1, 2].map((row) => (
                <View key={row} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ flex: 1, gap: 5 }}>
                    <SkeletonBlock width="42%" height={14} radius={6} />
                    <SkeletonBlock width="24%" height={10} radius={4} />
                  </View>
                </View>
              ))}
            </View>
          </View>
        </TwoColumn>
      </SkeletonGroup>
    </View>
  );
}
