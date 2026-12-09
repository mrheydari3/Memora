import { useEffect, useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { pushOnce } from '../../services/navigation';
import {
  CURRICULUM_TOTALS,
  LEVELS,
  getLesson,
  levelIndex,
  toneForLevel,
} from '../../services/engines/curriculum';
import { entriesByIds, findEntry } from '../../services/content/vocabulary';
import { useContentPrefetch } from '../../services/content/useContentPrefetch';
import { count, greeting, percent } from '../../services/engines/format';
import { isDue } from '../../services/engines/memory';
import { recommend } from '../../services/engines/recommendation';
import { masteryOf } from '../../services/memory-engin/projections';
import {
  nextLessonId,
  pickNextLesson,
  reviewQueue,
  weakWordIds,
} from '../../services/engines/session';
import { goalCopy, levelProgress, overview } from '../../services/engines/stats';
import {
  AppText,
  AudioButton,
  Button,
  Eyebrow,
  HeaderIcon,
  LevelBadge,
  Icon,
  Meter,
  Pane,
  ProgressRail,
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
  useWide,
} from '../../components/v4';
import { MiniBarChart } from '../../components/MiniBarChart';
import { colors as tokenColors } from '../../theme/tokens';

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
  const positionLevel =
    LEVELS.find((entry) => entry.code === positionLevelCode) ?? level;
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
      <View style={{ paddingTop: 8, gap: 20 }}>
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
          <View style={{ gap: 16 }}>
            <Pane tone="scene" style={{ gap: 14 }}>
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
                {view.overdue > 0 ? (
                  <Tag tone="warning" icon="calendar-check">
                    {view.overdue} overdue
                  </Tag>
                ) : view.streak > 0 ? (
                  <Tag tone="quiet" icon="flame">
                    {view.streak} day streak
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

              <ProgressRail
                label="Words by memory state"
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
              <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
                {[
                  [colors.success, `${count(Math.max(0, view.introduced - view.learning))} review`],
                  [colors.warning, `${count(view.learning)} learning`],
                  [tokenColors.outlineSoft, `${count(Math.max(0, level.words.length - view.introduced))} not started`],
                ].map(([color, label]) => (
                  <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 8, height: 8, borderRadius: radii.pill, backgroundColor: color }} />
                    <AppText variant="caption" tone="tertiary">
                      {label}
                    </AppText>
                  </View>
                ))}
              </View>

              <Button label={rec.cta} onPress={begin} />
              <AppText variant="caption" tone="tertiary">
                {rec.reason}
              </AppText>
            </Pane>

            <Pane style={{ gap: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <SectionTitle>Today</SectionTitle>
                  <AppText variant="caption" tone="tertiary">
                    {goal.headline}
                    {' · '}
                    {view.reviewsToday}{' '}
                    {view.reviewsToday === 1 ? 'scheduled review' : 'scheduled reviews'}
                  </AppText>
                </View>
                <Tag tone={view.goalComplete ? 'success' : 'quiet'} icon={view.goalComplete ? 'check' : 'flame'}>
                  {goal.badge}
                </Tag>
              </View>
              <Meter
                value={view.newToday / Math.max(1, view.dailyNewGoal)}
                label="Daily new-word goal"
              />
              {view.goalComplete ? (
                <AppText variant="caption" tone="tertiary">
                  {goal.hint}
                </AppText>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Tag>{view.streak} day streak</Tag>
                <Tag>Longest {view.longestStreak}</Tag>
                <Tag>{view.totalReviews > 0 ? `Review recall ${percent(view.reviewAccuracy)}` : 'No review recall yet'}</Tag>
              </View>
            </Pane>

            <Pane style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Eyebrow>{levelDone ? 'Level complete' : 'Continue your path'}</Eyebrow>
                <LevelBadge code={level.code} />
              </View>
              {lesson ? (
                <>
                  <View style={{ gap: 3 }}>
                    <SectionTitle level={3}>{lesson.name}</SectionTitle>
                    <AppText variant="bodySm" tone="muted">
                      Words {lesson.range} of {count(level.words.length)} in this level
                    </AppText>
                  </View>
                  <Meter
                    value={
                      lesson.wordIds.filter((id) => state.memory[id]?.introducedAt).length /
                      lesson.wordIds.length
                    }
                    label="Lesson progress"
                  />
                  <Button
                    label="Lesson overview"
                    variant="outline"
                    size="md"
                    onPress={() => pushOnce(router, `/lesson/${lesson.id}`)}
                  />
                </>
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
            </Pane>

            {weak.length > 0 ? (
              <Pane style={{ gap: 2 }}>
                <Eyebrow>Difficult words</Eyebrow>
                <Pressable
                  onPress={() => pushOnce(router, '/difficult' as never)}
                  accessibilityRole="button"
                  accessibilityLabel={`${weak.length} difficult words need attention`}
                  style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                >
                  <View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: radii.control,
                      backgroundColor: colors.warningSoft,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name="warning-circle" size={iconSize.lg} color={colors.warning} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="body" weight="semibold">
                      {weak.length}{' '}
                      {weak.length === 1 ? 'word needs' : 'words need'} attention
                    </AppText>
                    <AppText variant="bodySm" tone="muted" numberOfLines={2}>
                      {weak.slice(0, 3).map((word) => word.en).join(' · ')}
                    </AppText>
                  </View>
                  <AppText variant="bodySm" tone="accent">
                    Review
                  </AppText>
                </Pressable>
              </Pane>
            ) : null}
          </View>

          <View style={{ gap: 16 }}>
            {wordOfDay ? (
              <Pane style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Eyebrow>Word of the day</Eyebrow>
                  <View style={{ flexDirection: 'row', gap: 2 }}>
                    <AudioButton
                      text={wordOfDay.en}
                      backText={wordOfDay.fa}
                      small
                      onError={setSpeechError}
                    />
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

            <Pane style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText variant="body" weight="semibold">
                  This week
                </AppText>
                <AppText variant="caption" tone="tertiary">
                  {view.activity.reduce((sum, day) => sum + day.count, 0)}{' '}
                  {view.activity.reduce((sum, day) => sum + day.count, 0) === 1 ? 'review' : 'reviews'}
                </AppText>
              </View>
              <MiniBarChart
                data={view.activity.map((day, index) => ({
                  value: day.count,
                  label: day.label,
                  highlight: index === view.activity.length - 1,
                }))}
                height={76}
                emptyLabel="No reviews yet — your first session starts the chart."
              />
              <AppText variant="caption" tone="tertiary">
                Measured activity — scheduled reviews recorded on each day.
              </AppText>
            </Pane>

            <SearchEntry
              onPress={() => pushOnce(router, '/dictionary')}
              label={`Search ${count(CURRICULUM_TOTALS.full)} words`}
            />

            {duePreview.length > 0 ? (
              <Pane style={{ gap: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Eyebrow>Due now</Eyebrow>
                  <AppText variant="caption" tone="tertiary">
                    {view.due}
                  </AppText>
                </View>
                {duePreview.map((word) => (
                  <WordRow
                    key={word.id}
                    word={word}
                    memory={state.memory[word.id]}
                    master={masteryOf(state, word.id).mastered}
                    onPress={() => pushOnce(router, `/word/${word.id}`)}
                  />
                ))}
                <Button
                  label="Open review"
                  variant="secondary"
                  size="md"
                  onPress={() => pushOnce(router, '/review')}
                />
              </Pane>
            ) : null}

            <Pane style={{ gap: 4 }}>
              <Eyebrow>Curriculum</Eyebrow>
              <AppText variant="body" weight="semibold">
                {count(CURRICULUM_TOTALS.full)} words · {count(CURRICULUM_TOTALS.lessons)} lessons
              </AppText>
              <AppText variant="caption" tone="tertiary">
                A1–C1, stored offline. Five levels, {count(CURRICULUM_TOTALS.units)} units.
              </AppText>
            </Pane>
          </View>
        </TwoColumn>
      </View>
    </V4Screen>
  );
}

function HomeSkeleton() {
  const { width } = useWindowDimensions();
  const stackLegend = width < 360;
  const stackToday = width < 360;
  return (
    <View style={{ paddingTop: 8, gap: 20 }}>
      <SkeletonGroup label="Loading Home" gap={20}>
        <SkeletonBlock width={168} height={20} radius={6} />

        <TwoColumn>
          <View style={{ gap: 16 }}>
            <Pane tone="scene" style={{ gap: 14, minHeight: stackLegend ? 356 : 331 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <SkeletonBlock width={96} height={14} radius={5} />
                <SkeletonBlock width={78} height={30} radius={999} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                <SkeletonBlock width={42} height={48} radius={12} />
                <SkeletonBlock width={112} height={18} radius={7} style={{ marginBottom: 6 }} />
              </View>
              <SkeletonBlock width="62%" height={18} radius={6} />
              <SkeletonBlock height={10} radius={999} />
              {stackLegend ? (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 14 }}>
                    <SkeletonBlock width={64} height={14} radius={5} />
                    <SkeletonBlock width={58} height={14} radius={5} />
                  </View>
                  <SkeletonBlock width={82} height={14} radius={5} />
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 14 }}>
                  <SkeletonBlock width={64} height={14} radius={5} />
                  <SkeletonBlock width={58} height={14} radius={5} />
                  <SkeletonBlock width={82} height={14} radius={5} />
                </View>
              )}
              <SkeletonBlock height={52} radius={14} />
              <SkeletonText
                lines={width >= 700 ? 1 : stackLegend ? 3 : 2}
                lineHeight={12}
                gap={6}
              />
            </Pane>

            <Pane style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <SkeletonBlock width={72} height={20} radius={7} />
                <SkeletonBlock width={64} height={26} radius={999} />
              </View>
              <SkeletonBlock width="58%" height={14} radius={6} />
              <SkeletonBlock height={8} radius={999} />
              {stackToday ? (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <SkeletonBlock width={72} height={26} radius={999} />
                    <SkeletonBlock width={76} height={26} radius={999} />
                  </View>
                  <SkeletonBlock width={82} height={26} radius={999} />
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <SkeletonBlock width={72} height={26} radius={999} />
                  <SkeletonBlock width={76} height={26} radius={999} />
                  <SkeletonBlock width={82} height={26} radius={999} />
                </View>
              )}
            </Pane>

            <Pane style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <SkeletonBlock width={108} height={10} radius={5} />
                <SkeletonBlock width={40} height={22} radius={8} />
              </View>
              <SkeletonBlock width={92} height={28} radius={7} />
              <SkeletonBlock width="52%" height={18} radius={6} />
              <SkeletonBlock height={8} radius={999} />
              <SkeletonBlock height={44} radius={14} />
            </Pane>

          </View>

          <View style={{ gap: 16 }}>
            <Pane style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <SkeletonBlock width={98} height={10} radius={5} />
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <SkeletonBlock width={32} height={32} radius={999} />
                  <SkeletonBlock width={32} height={32} radius={999} />
                </View>
              </View>
              <SkeletonBlock width={86} height={32} radius={8} />
              <SkeletonBlock width={64} height={28} radius={6} />
              <SkeletonBlock width="92%" height={20} radius={5} />
            </Pane>

            <Pane style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <SkeletonBlock width={72} height={14} radius={6} />
                <SkeletonBlock width={56} height={10} radius={5} />
              </View>
              <View style={{ height: 126, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                {[52, 68, 58, 82, 64, 74, 54].map((height, index) => (
                  <SkeletonBlock key={index} height={height} radius={4} style={{ flex: 1 }} />
                ))}
              </View>
              <SkeletonBlock width="76%" height={16} radius={5} />
            </Pane>

            <SkeletonBlock height={46} radius={14} />

            <Pane style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <SkeletonBlock width={64} height={10} radius={5} />
                <SkeletonBlock width={18} height={10} radius={5} />
              </View>
              {[0, 1, 2].map((row) => (
                <View
                  key={row}
                  style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <SkeletonBlock width="42%" height={14} radius={6} />
                    <SkeletonBlock width="24%" height={10} radius={4} />
                  </View>
                  <SkeletonBlock width={54} height={26} radius={999} />
                </View>
              ))}
              <SkeletonBlock height={44} radius={14} style={{ marginTop: 6 }} />
            </Pane>
          </View>
        </TwoColumn>
      </SkeletonGroup>
    </View>
  );
}
