import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { useResponsive } from '../../hooks/useResponsive';
import { useTextScale } from '../../hooks/useTextScale';
import { pushOnce } from '../../services/navigation';
import { LEVELS, getLesson, levelIndex } from '../../services/engines/curriculum';
import { useContentPrefetch } from '../../services/content/useContentPrefetch';
import { count, greeting } from '../../services/engines/format';
import { isFirstRun, recommend } from '../../services/engines/recommendation';
import { nextLessonId, pickNextLesson } from '../../services/engines/session';
import { weakWords } from '../../services/memory/policy/ranking';
import { goalCopy, levelProgress, overview } from '../../services/engines/stats';
import {
  AppText,
  AudioButton,
  Button,
  Eyebrow,
  HeaderIcon,
  Meter,
  Pane,
  ProgressRail,
  QuietLinks,
  Row,
  SavedButton,
  SectionTitle,
  SkeletonBlock,
  SkeletonGroup,
  Tag,
  TwoColumn,
  V4Screen,
  colors,
  fills,
  radii,
  spacing,
  useWide,
} from '../../components/v4';
import { ReviewPill } from '../../components/ReviewPill';
import { NoticeLine } from '../../components/NoticeLine';
import { TodayInstallRow, TodayUpdateBar } from '../../components/TodayTrust';

/**
 * Today — one action, then the rest of the app in one quiet row.
 *
 * The recommendation still owns the top of the page and its rules are
 * unchanged: one figure or one title, one sentence that says why, one action.
 * What changed in 4.4 is the shape below it. The page used to print the same
 * lesson twice — once as the hero eyebrow ("Continue your path") and again as a
 * section with the same heading — and the same goal number three times ("20 new
 * words today", "20 to the goal", "0 of 20 new words"). It also carried a due
 * list that /review already owns and a search field that the app bar already
 * opens. Now: hero, goal, next lesson, one quiet row, then the week and the
 * word of the day.
 *
 * Tap cost of the daily loop is unchanged (the hero starts the review or the
 * lesson in one press), and the path to the next lesson when the hero is a
 * review is one press instead of three.
  */

/**
 * A display step for the hero (A4).
 *
 * At 100% `minPx` is the size this page had in 4.4.4, unchanged. On web the
 * step is emitted in rem, so the browser's text setting grows it with the rest
 * of the page, and the `clamp()` ceiling stops it at `maxPx` instead of letting
 * a long number run out of its pane. Native keeps logical pixels: the platform
 * scale already reaches these styles there.
 */
function heroStep(minPx: number, maxPx: number): number {
  if (Platform.OS !== 'web') return minPx;
  const min = minPx / 16;
  const max = maxPx / 16;
  if (min === max) return `${min}rem` as unknown as number;
  return `clamp(${min}rem, 10vw, ${max}rem)` as unknown as number;
}

export default function HomeScreen() {
  const router = useRouter();
  const wide = useWide();
  const { mobile } = useResponsive();
  // A4: at 200% text the hero's own block is taller than the fold on a 320 px
  // phone, so the one row that opens Review moves above the goal pane. The
  // order only changes for a learner who has asked for large text; at 100% the
  // page is the 4.4.4 page.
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
  const weakCount = useMemo(() => weakWords(state, 60, { now: new Date() }).length, [state]);
  const { largeText } = useTextScale();
  // A learner who has studied nothing gets the first-lesson plan, and the goal
  // pane waits until there is history to report (plan §3.2).
  const newLearner = isFirstRun(state, view);
  const hasCompletedLesson = Object.values(state.lessons).some((entry) =>
    Boolean(entry.completedAt)
  );

  const wordOfDay = useMemo(() => {
    const day = Math.floor(now.getTime() / 86_400_000);
    const pool = level.words;
    return pool.length > 0 ? pool[day % pool.length] : undefined;
  }, [level, now]);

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
        else if (rec.lessonId) pushOnce(router, `/lesson/${rec.lessonId}`);
        return;
      case 'practice':
        if (startPractice('difficult', state.prefs.level)) pushOnce(router, '/session');
        else pushOnce(router, '/practice');
        return;
      default:
        pushOnce(router, '/practice');
    }
  };

  /**
   * The next lesson, in one press.
   *
   * 4.4 makes this row start the lesson session, the way the hero does. The row
   * used to open the lesson page, which then asked "Start lesson" again: two
   * presses and two identical labels for one intention. A learner who wants the
   * lesson's word list and step count opens Learn instead, and the lesson page
   * keeps that detail.
   */
  const openNextLesson = () => {
    // The row is shown only when no session exists (plan §1.3 B12), so it can
    // never open a session it does not name.
    if (lesson && startLesson(lesson.id)) pushOnce(router, '/session');
    else if (lesson) pushOnce(router, `/lesson/${lesson.id}`);
    else pushOnce(router, nextLevel ? `/level/${nextLevel.code}` : '/practice');
  };

  if (!loaded) {
    return (
      <V4Screen
        brand={!wide}
        title={wide ? 'Today' : undefined}
        maxWidth={980}
        tabClearance
        actions={
          <SkeletonGroup label="Loading Today actions">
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
  // One number on Today (plan §1.3 B2): the figure states it and the pill repeats
  // it as its own action, so the hero's button names the action without a third
  // copy of the count.
  const heroCta = reviewFigure && rec.kind !== 'offline-review' ? 'Start review' : rec.cta;
  // The hero already says the lesson when it recommends one; the row below is
  // for the times it recommends a review instead.
  const heroIsLesson = rec.action === 'lesson';
  // The one quiet row, defined once: its position is the only thing large text
  // moves (A4), never its contents.
  const quietLinks = (
    <QuietLinks
      links={[
        {
          label: 'Words to review',
          onPress: () => pushOnce(router, '/review'),
          testID: 'today-review-link',
        },
        { label: 'Practice', onPress: () => pushOnce(router, '/practice') },
        ...(weakCount > 0
          ? [
              {
                label: `Difficult words (${count(weakCount)})`,
                onPress: () => pushOnce(router, '/difficult' as never),
              },
            ]
          : []),
      ]}
    />
  );

  return (
    <V4Screen
      brand={!wide}
      title={wide ? 'Today' : undefined}
      maxWidth={980}
      tabClearance
      overlay={<TodayUpdateBar />}
      actions={
        <>
          {/* At 200 % text on a phone the body has no room for a second row above
              the fold, so the pill rides in the bar, where the leading row already
              exists (A4 keeps the quiet review link on the first screen). */}
          {largeText && view.reviewSessionSize > 0 ? (
            <ReviewPill
              count={view.reviewSessionSize}
              testID="today-review-pill"
              onPress={() => pushOnce(router, '/review')}
            />
          ) : null}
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
      <View style={{ paddingTop: 8, gap: largeText ? spacing.tight : spacing.section }}>
        {/* The greeting keeps the row, and the Review pill shares it: the count
            and its action are one control, on the first screen at any text size
            (plan §3.2, A4). Count 0 draws nothing, so a learner with an empty
            queue sees the greeting alone. */}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <AppText variant="bodySm" tone="tertiary">
            {greeting(now)} · {positionLevel.code} {positionLevel.name}
          </AppText>
          {view.reviewSessionSize > 0 && !largeText ? (
            <ReviewPill
              count={view.reviewSessionSize}
              testID="today-review-pill"
              onPress={() => pushOnce(router, '/review')}
            />
          ) : null}
        </View>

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
                {largeText && mobile ? null : <Eyebrow>{rec.eyebrow}</Eyebrow>}
              </View>

              {reviewFigure ? (
                <View style={{ gap: 4 }}>
                  <View
                    style={{
                      // At large text the caption wraps beside the figure and the
                      // pair overprints its own lines: below it, they stack.
                      flexDirection: largeText ? 'column' : 'row',
                      alignItems: largeText ? 'flex-start' : 'flex-end',
                      gap: largeText ? 0 : 10,
                    }}
                  >
                    <AppText
                      variant="display"
                      headingLevel={2}
                      testID="today-review-figure"
                      style={{
                        // rem on web: the figure follows the reader's text size
                        // like every word beside it, and the clamp() ceiling keeps
                        // it inside the pane above the wide layout's 56 px (A4).
                        fontSize: wide ? heroStep(56, 56) : heroStep(44, 56),
                        // A unitless line height, as a string: the number in this
                        // style is a px value to React Native Web, so a bare
                        // 48/44 became a 1.09px line box whose glyphs overlapped
                        // the line below at any text size.
                        lineHeight: (wide ? '1.04' : '1.09') as unknown as number,
                        letterSpacing: wide ? -2 : -1.4,
                      }}
                    >
                      {count(view.reviewSessionSize)}
                    </AppText>
                    {largeText ? null : (
                      <AppText variant="headline" tone="muted" style={{ paddingBottom: 7 }}>
                        {view.reviewSessionSize === 1 ? 'word ready' : 'words ready'}
                      </AppText>
                    )}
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
                      // The hero's title is text too: rem, so 200% grows it.
                      fontSize:
                        rec.title.length > 24
                          ? heroStep(wide ? 30 : 28, wide ? 30 : 28)
                          : heroStep(wide ? 36 : 32, wide ? 36 : 32),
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
                  accessible label already state them. At 200% on a phone the
                  rail and the reason below give their height to the day's
                  entry, so Review stays on the first screen (A4). */}
              {largeText && mobile ? null : (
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
              )}

              <Button label={heroCta} onPress={begin} />
              {/* The recommendation's reason: one line, and the only place it
                  is said. It is why the button says Resume. */}
              {largeText && mobile ? null : (
                <AppText variant="caption" tone="tertiary">
                  {rec.reason}
                </AppText>
              )}
            </Pane>

            {/* One quiet line, not a banner (plan §1.4 C9): the same sentence,
                stated once, in the page flow under the hero. */}
            {state.simulatedOffline ? (
              <NoticeLine icon="wifi-slash" testID="today-offline">
                Offline. Your curriculum, queue and progress are stored on this device.
              </NoticeLine>
            ) : null}

            {largeText ? quietLinks : null}

            {/* A new learner has no goal history yet: the goal waits until the
                first lesson ends (plan §3.2 states table). */}
            {newLearner ? null : (
            <Pane style={{ gap: spacing.tight }}>
              {/* Not "Today": on a wide screen the app bar already says Today as
                  the page's h1, and two headings with one word read as a repeat. */}
              <SectionTitle>Daily goal</SectionTitle>
              {/* The goal states its own count once. A second "20 to the goal"
                  tag said the same number in other words, and the completion
                  tick is the only thing the tag still carries. */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                {view.goalComplete ? (
                  <Tag tone="success" icon="check">
                    Goal met
                  </Tag>
                ) : null}
                <AppText variant="bodySm" tone="muted">
                  {goal.headline}
                  {' · '}
                  {view.reviewsToday}{' '}
                  {view.reviewsToday === 1 ? 'review today' : 'reviews today'}
                </AppText>
              </View>
              <Meter value={view.newToday / Math.max(1, view.dailyNewGoal)} label="Daily new-word goal" />
              <AppText variant="caption" tone="tertiary">
                {view.goalComplete ? goal.hint : `${view.streak} day streak · longest ${view.longestStreak}`}
              </AppText>
            </Pane>
            )}

            {/* Shown only when no session exists, so its purpose cannot change
                under the label (plan §1.3 B12). */}
            {lesson && !heroIsLesson && !state.session ? (
              <Row
                icon="book-open-text"
                title={`Next lesson · ${lesson.name}`}
                subtitle={`${lesson.level} · start it now`}
                onPress={openNextLesson}
              />
            ) : null}
            {!lesson ? (
              <Row
                icon="map-trifold"
                title={nextLevel ? `Level complete · open ${nextLevel.code}` : 'Practise for fun'}
                subtitle={
                  nextLevel
                    ? `Every ${level.code} lesson is done. ${nextLevel.code} ${nextLevel.name} is next.`
                    : 'Every lesson in the course is done.'
                }
                onPress={() => pushOnce(router, nextLevel ? `/level/${nextLevel.code}` : '/practice')}
              />
            ) : null}

            {/* The one ask, once: after the third session and never while a
                session is open (plan §3.9.6). It sits under the day's action. */}
            <TodayInstallRow
              sessions={state.studyLog.length}
              inSession={Boolean(state.session)}
            />

            {/* One quiet row: every door that is not the day's action, in text,
                at a 44px target. The dictionary and statistics stay in the app
                bar above, so they are not repeated here. */}
            {largeText ? null : quietLinks}
          </View>

          <View style={{ gap: spacing.section }}>
            {/* Only after a completed lesson: before that it is a detour at the
                moment the learner has decided to start (plan §1.3 B3). */}
            {wordOfDay && hasCompletedLesson ? (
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
                  // The word, translation and example name the control: a
                  // synthesized label could not contain every visible run, so
                  // axe saw a label/content mismatch. The hint states the action.
                  accessibilityRole="button"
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
      <SkeletonGroup label="Loading Today" gap={spacing.section}>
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
              <SkeletonBlock width={72} height={22} radius={7} />
              <SkeletonBlock width="58%" height={14} radius={6} />
              <SkeletonBlock height={8} radius={999} />
              <SkeletonBlock width="46%" height={12} radius={5} />
            </Pane>

            <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <SkeletonBlock width={34} height={34} radius={10} />
              <View style={{ flex: 1, gap: 5 }}>
                <SkeletonBlock width="44%" height={16} radius={6} />
                <SkeletonBlock width="32%" height={12} radius={5} />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 20 }}>
              <SkeletonBlock width={112} height={14} radius={6} />
              <SkeletonBlock width={72} height={14} radius={6} />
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
          </View>
        </TwoColumn>
      </SkeletonGroup>
    </View>
  );
}
