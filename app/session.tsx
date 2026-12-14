import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { engineMessage, useLearningStore } from '../store/useLearningStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAnswerSounds } from '../hooks/useAnswerSounds';
import {
  currentStep,
  expectedAnswer,
  sessionProgress,
  sessionScopeLabel,
  stepWord,
  type MatchTap,
} from '../services/engines/session';
import { previewsFor } from '../services/memory/policy/schedule';
import { deliveredEntry } from '../services/content/vocabulary';
import { useOfflineCards } from '../services/content/useOfflineCards';
import type { Rating } from '../services/engines/types';
import type { EngineRecord } from '../services/memory/model/types';
import {
  AppText,
  Button,
  Eyebrow,
  HeaderIcon,
  LevelBadge,
  Icon,
  Meter,
  Pane,
  SkeletonBlock,
  SkeletonGroup,
  SkeletonText,
  colors,
  fills,
  iconSize,
  radii,
} from '../components/v4';
import { Screen } from '../components/Screen';
import { StorageNotice, useStorageNoticeCount } from '../components/StorageNotice';
import { usePageDrawsNotice } from '../components/noticePlacement';
import { useResponsive } from '../hooks/useResponsive';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { RatingButtons, RATING_LABELS, ratingLayout, type RatingPreview } from '../components/RatingButtons';
import { HapticPressable } from '../components/haptics/HapticPressable';
import { AnswerTile, type AnswerTileState } from '../components/session/AnswerTile';
import { SessionDock } from '../components/session/SessionDock';
import { VocabCard } from '../components/session/VocabCard';
import { ListeningPrompt } from '../components/session/ListeningPrompt';
import { deliverInteraction } from '../services/interaction-runtime';
import { PageHeader } from '../components/v3/PageHeader';
import { spacing, typography } from '../theme/tokens';
import { useTextScale } from '../hooks/useTextScale';

const SESSION_MAX_WIDTH = 760;

export default function SessionScreen() {
  const router = useRouter();
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const choose = useLearningStore((store) => store.choose);
  const answerText = useLearningStore((store) => store.answerText);
  const next = useLearningStore((store) => store.next);
  const reveal = useLearningStore((store) => store.reveal);
  const rate = useLearningStore((store) => store.rate);
  const undo = useLearningStore((store) => store.undo);
  const match = useLearningStore((store) => store.match);
  const pause = useLearningStore((store) => store.pause);
  const resume = useLearningStore((store) => store.resume);
  const discard = useLearningStore((store) => store.discard);
  const toggleBookmark = useLearningStore((store) => store.toggleBookmark);
  const actionError = useLearningStore((store) => store.actionError);
  const clearActionError = useLearningStore((store) => store.clearActionError);

  const session = state.session;
  const step = session ? currentStep(session) : null;
  // The storage rows belong to the dock on a phone (5.0.9): its note line is
  // already reserved, so the row costs the card nothing and covers nothing.
  // The shell's floating row stands down because this screen draws the row.
  const { mobile } = useResponsive();
  const focused = useIsFocused();
  const noticeCount = useStorageNoticeCount();
  const dockNotice = mobile && noticeCount > 0;
  usePageDrawsNotice(dockNotice && focused);
  // The device's store answers first, the bundle second. Both carry the same
  // card — same entry, same two examples, same spans — so what the screen shows
  // does not change; only the path the text came from does.
  const offline = useOfflineCards();
  const word = useMemo(() => {
    const stored = step ? offline.card(step.wordId) : null;
    return stored ? deliveredEntry(stored) : stepWord(step);
  }, [step, offline]);
  // Four FSRS scheduler calls per render, and an answer re-renders this screen
  // several times (optimistic commit, save result). Memoised on the record it
  // reads, so the previews cost is paid once per card, not once per render.
  // Declared before the early returns: a hook after them changes the hook order
  // between the skeleton render and the session render.
  const memory = step ? state.memory[step.wordId] : undefined;
  // Previewed by whichever engine schedules this store, so the four buttons
  // promise exactly the interval the answer will get.
  // A new library has no marker yet, so its scheduler is loaded when the
  // session starts rather than at launch. Answering before it is ready would be
  // rejected, so wait for the install and then re-render the interval previews.
  const [schedulerReady, setSchedulerReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void useLearningStore
      .getState()
      .prepareScheduler()
      .finally(() => {
        if (alive) setSchedulerReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  const previews = useMemo(
    () => (step ? previewsFor({ wordId: step.wordId, record: memory }) : []),
    [state, step, memory, schedulerReady]
  );
  const feedback = session?.feedback ?? null;
  // Answer cues are opt-in: only an explicit `true` plays, so a default profile
  // (and a stored profile without the field) stays silent.
  const soundEnabled = useSettingsStore((store) => store.settings.soundEnabled === true);
  const playAnswerSound = useAnswerSounds(soundEnabled);
  const lastFeedback = useRef(feedback);
  const [typed, setTyped] = useState('');
  // One total clock for Speed Challenge, and none for Quick Recall (B7). The
  // run is timed, not the card: the learner asked for speed, so the number
  // counts the session's own active time, is read-only, and never resets per
  // card. It restarts only when a different session opens.
  const speedClock = session?.kind === 'practice' && session.mode === 'speed';
  const [speedSeconds, setSpeedSeconds] = useState(0);
  useEffect(() => {
    if (!speedClock || !session) return;
    const read = () => {
      const open = session.activeSince ? Date.now() - Date.parse(session.activeSince) : 0;
      const active = (session.activeMs ?? 0) + (Number.isFinite(open) ? open : 0);
      setSpeedSeconds(Math.max(0, Math.floor(active / 1000)));
    };
    read();
    const tick = setInterval(read, 1000);
    return () => clearInterval(tick);
  }, [speedClock, session?.id, session?.activeSince, session?.activeMs]);
  // The receipt for the tap that just happened (B9): after a rating, the note
  // slot says which interval was applied and offers Undo, on the next card.
  const [applied, setApplied] = useState<{ rating: Rating; label: string } | null>(null);
  // The grid the rating step will show decides how much room the dock reserves
  // before the reveal, so turning "Show answer" into four tiles moves nothing.
  const { width: windowWidth } = useWindowDimensions();
  const { largeText } = useTextScale();
  const ratings = ratingLayout(windowWidth, largeText);
  // The stage's own scroll region, for a typed step: the field and its button
  // must be scrolled into the space the keyboard leaves (A2).
  const stageScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // The store hydrates after the first render, so read the starting index when
  // the loaded session arrives; otherwise a reload always looks like index 0
  // and the “Resumed” marker never appears.
  const [startIndex, setStartIndex] = useState<number | null>(null);
  const [startDone, setStartDone] = useState<number | null>(null);
  // The exit sheet: the outcome is stated before the tap that causes it (A1).
  const [exitOpen, setExitOpen] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  useEffect(() => {
    if (!loaded || !session || startIndex !== null) return;
    setStartIndex(session.index);
    setStartDone(session.done);
  }, [loaded, session, startIndex]);

  useEffect(() => {
    if (!loaded || session) return;
    if (state.lastResult) router.replace('/results');
    else router.replace('/home');
  }, [loaded, session, state.lastResult, router]);

  // The persisted session starts paused after a reload. Opening its screen
  // starts a fresh active interval, so time spent away is never counted.
  useEffect(() => {
    if (!loaded || !session) return;
    resume();
    return () => pause();
  }, [loaded, session?.id, resume, pause]);

  // Backgrounding the tab or sleeping the phone stops the active clock; the
  // same session resumes when the page becomes visible again.
  useEffect(() => {
    if (!session || typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') pause();
      else resume();
    };
    const onPageHide = () => pause();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [session?.id, resume, pause]);

  useEffect(() => {
    setTyped('');
    // A refusal belongs to the card it was made on; moving on clears it.
    clearActionError();
  }, [session?.index, clearActionError]);

  // The rating receipt lives only until the next card is opened: revealing its
  // meaning, or judging it, is the learner moving on, and the guidance the
  // note usually carries is more useful then.
  useEffect(() => {
    if (!session) return;
    if (session.revealed || session.feedback) setApplied(null);
  }, [session?.revealed, session?.feedback, session?.id]);

  useEffect(() => {
    const previous = lastFeedback.current;
    lastFeedback.current = feedback;
    if (!feedback || feedback === previous) return;
    playAnswerSound(feedback.correct);
    // The outcome channel, and the reason it lives here rather than in a press:
    // the engine's feedback was already spent on the answer itself. This event
    // carries a *real* result the session produced, so a success may only exist
    // after the scheduler has judged the answer.
    //
    // Not deduped: two correct answers in a row are two real outcomes, and
    // collapsing them would silence every second one.
    deliverInteraction({
      intent: feedback.correct ? 'outcome.correct' : 'outcome.incorrect',
      target: 'session-answer',
      modality: 'outcome',
      outcome: feedback.correct ? 'correct' : 'incorrect',
      dedupe: false,
    });
  }, [feedback, playAnswerSound]);

  useEffect(() => {
    if (step && (step.kind === 'spell' || step.kind === 'cloze') && !feedback) {
      const timer = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [step, feedback]);

  /**
   * Keep a typed step's field and its own button in the visible band.
   *
   * With a keyboard open the stage is the only part of the screen that can
   * give way, and the field block is its last content: scrolling it to the end
   * puts the input, "Check answer" and, after the check, the new "Continue"
   * directly above the dock instead of under the keys (A2). Runs on the card,
   * on focus and on the verdict, because each of those can change the height.
   */
  const showTypedBlock = () => {
    if (typeof window === 'undefined') return;
    setTimeout(() => stageScroll.current?.scrollToEnd?.({ animated: false }), 0);
  };

  useEffect(() => {
    if (step?.kind === 'spell' || step?.kind === 'cloze') showTypedBlock();
  }, [session?.index, feedback, step?.kind]);

  const advance = () => {
    if (feedback) {
      next();
      return;
    }
    if (step?.kind === 'intro') {
      // The introduction has two presses: reveal the meaning, then move on.
      if (session?.revealed) next();
      else reveal();
      return;
    }
    if (step?.kind === 'rate' && !session?.revealed) reveal();
  };

  /**
   * The X is not one action. Practice discards the run; a lesson and a review
   * pause it, and the work is kept. Until 4.5 the control said "Close session"
   * for all three, so the one place a tap loses work looked exactly like the
   * two places where it keeps it (A1).
   *
   * The header now names the outcome, and the press opens a sheet that states
   * it in full before anything happens. The sheet is the only change: the
   * work itself is the same — practice is discarded, a lesson or review is
   * paused and stays resumable.
   */
  const exitCopy = (() => {
    if (session?.kind === 'practice') {
      return {
        label: 'End practice',
        title: 'End this practice?',
        body: 'This run ends and its result is not saved. Your review schedule does not change.',
        // Names the loss and the only thing that does not change.
        confirm: 'Leave and lose this run',
        keep: 'Keep going',
        destructive: true,
      };
    }
    if (session?.kind === 'review') {
      const answers = session.done;
      return {
        label: 'Pause review',
        title: 'Pause this review?',
        body: `${answers} ${answers === 1 ? 'answer is' : 'answers are'} saved. Their next dates are already set.`,
        confirm: 'Leave, resume later',
        keep: 'Keep going',
        destructive: false,
      };
    }
    return {
      label: 'Pause lesson',
      title: 'Pause this lesson?',
      body: 'Your answers are saved. Today will offer Resume.',
      confirm: 'Leave, resume later',
      keep: 'Keep going',
      destructive: false,
    };
  })();

  const closeSession = () => {
    if (session?.kind === 'practice') discard();
    else pause();
    router.replace('/home');
  };

  const submitText = () => {
    if (!step || (step.kind !== 'spell' && step.kind !== 'cloze') || !typed.trim() || feedback) return;
    answerText(typed);
  };

  // The handler reads the current step, so it is assigned to a ref every render
  // and the listener is attached once. The old dependency-less effect removed
  // and re-added a window listener on every render of the answer path (STAB-030).
  const onKeyRef = useRef<(event: KeyboardEvent) => void>(() => {});

  useEffect(() => {
    onKeyRef.current = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      // A focused typing field owns Enter; it advances through its own
      // onSubmitEditing handler, including after feedback.
      if (typing) return;
      if (step?.kind === 'choice' && !feedback && /^[1-4]$/.test(event.key)) {
        const option = step.options[Number(event.key) - 1];
        if (option) choose(option.id);
        return;
      }
      if (step?.kind === 'rate' && session?.revealed && /^[1-4]$/.test(event.key)) {
        const value = Number(event.key) as Rating;
        // The keyboard path gets the same receipt as the button (B9).
        setApplied({
          rating: value,
          label: previews.find((entry) => entry.rating === value)?.label ?? '',
        });
        rate(value);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        // Enter after feedback advances every exercise kind, including a
        // typed one whose input is now read-only.
        if (feedback) next();
        else if (step?.kind === 'spell' || step?.kind === 'cloze') submitText();
        else advance();
      }
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const listener = (event: KeyboardEvent) => onKeyRef.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  if (!loaded) return <SessionSkeleton />;

  if (!session || !step || !word) {
    return (
      <Screen scroll={false}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <AppText variant="body" tone="muted">
            Closing session…
          </AppText>
        </View>
      </Screen>
    );
  }

  const progress = sessionProgress(session);
  // A reload on a card whose answer is still on screen has index 0 but a done
  // count, and that is still a resumed session rather than a fresh one.
  const resumed = (startIndex ?? 0) > 0 || (startDone ?? 0) > 0;
  const title = session.kind === 'review' ? 'Review' : session.label;
  const isVocabStep = step.kind === 'intro' || step.kind === 'rate';
  const isTypedStep = step.kind === 'spell' || step.kind === 'cloze';
  // The scope the run studies, in the same words the result will use (B6).
  const scope = sessionScopeLabel(session);
  // Speed's one clock, in minutes and seconds (B7): the session's own active
  // time, never a per-card stopwatch and never reset by an answer.
  const sessionClock = `${Math.floor(speedSeconds / 60)}:${String(
    speedSeconds % 60
  ).padStart(2, '0')}`;

  const header = (
    <PageHeader
      title={title}
      leading={
        <HeaderIcon icon="x" label={exitCopy.label} onPress={() => setExitOpen(true)} />
      }
      actions={
        speedClock ? (
          <View
            testID="session-timer"
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <AppText variant="caption" tone="tertiary" style={{ fontVariant: ['tabular-nums'] }}>
              {sessionClock}
            </AppText>
          </View>
        ) : session.kind === 'review' && session.undo.length > 0 ? (
          <HapticPressable
            intent="review.undo"
            onPress={() => {
              // A late change clears the receipt too: it describes a rating
              // that no longer exists.
              setApplied(null);
              undo();
            }}
            accessibilityRole="button"
            accessibilityLabel="Undo last review"
            style={{
              minHeight: 44,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              justifyContent: 'center',
            }}
          >
            <Icon name="arrow-u-up-left" size={iconSize.sm} color={colors.primary} />
            <AppText variant="bodySm" tone="accent" weight="semibold">
              Undo
            </AppText>
          </HapticPressable>
        ) : undefined
      }
      maxWidth={SESSION_MAX_WIDTH}
    />
  );

  /**
   * The note line. It never restates an answer: the cloze answer is drawn in
   * the sentence itself, and a choice's verdict is drawn in its own row. What
   * is left is guidance, plus the one thing the learner cannot see — the
   * correct spelling of a typed answer.
   */
  const receipt =
    applied &&
    step.kind === 'rate' &&
    !session.revealed &&
    session.kind === 'review' &&
    // The engine can only undo a rating it wrote into a schedule. A practice
    // run writes none, so it never offers the control (B9).
    session.undo.length > 0
      ? applied
      : null;

  const note = (() => {
    if (receipt) {
      return (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <AppText
            testID="rating-echo"
            variant="caption"
            tone="muted"
            style={{ flexShrink: 1 }}
          >
            {`${RATING_LABELS[receipt.rating]} · next in ${receipt.label || '—'}`}
          </AppText>
          <HapticPressable
            testID="rating-echo-undo"
            intent="review.undo"
            onPress={() => {
              setApplied(null);
              undo();
            }}
            accessibilityRole="button"
            accessibilityLabel="Undo last rating"
            style={{
              minHeight: 44,
              minWidth: 44,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppText variant="bodySm" tone="accent" weight="semibold">
              Undo
            </AppText>
          </HapticPressable>
        </View>
      );
    }
    if (step.kind === 'match') {
      return feedback ? 'Round complete.' : 'Match all four pairs to continue.';
    }
    if (feedback) {
      // A choice's verdict is already written in its own row, so repeating it
      // here would be the duplicate the fix removes. A typed answer has no row
      // to carry it, so the verdict lives here — beside the spelling when the
      // exercise is spelling. Neither case restates a cloze answer: that one is
      // now drawn inside the sentence itself.
      if (step.kind === 'choice') {
        // The verdict is written in its own row, so there is nothing left to
        // say above Continue. 4.4.1 removed the confirmation line here.
        return undefined;
      }
      return (
        <VerdictLine
          tone={feedback.correct ? 'success' : 'warning'}
          label={feedback.correct ? 'Correct' : 'Not quite'}
          detail={step.kind === 'spell' ? word.en : undefined}
          icon={
            <Icon
              name={feedback.correct ? 'check-circle' : 'x-circle'}
              size={iconSize.sm}
              color={feedback.correct ? colors.success : colors.warning}
            />
          }
        />
      );
    }
    switch (step.kind) {
      case 'choice':
        return 'Choose one answer. Keys 1–4 work too.';
      case 'spell':
        return 'Type the English word, then check.';
      case 'cloze':
        return 'Fill the blank, then check. The answer appears in the sentence.';
      case 'intro':
        return session.revealed
          ? 'Read both examples, then continue.'
          : 'Read the word, then reveal the meaning.';
      case 'rate':
        return session.revealed ? undefined : 'Say the meaning to yourself, then reveal.';
      default:
        return undefined;
    }
  })();

  const action = (() => {
    // A typed step carries its own action, in the stage, under the field (A2).
    if (isTypedStep) return undefined;
    if (step.kind === 'rate' && session.revealed) {
      return (
        <RatingButtons
          previews={previews as readonly RatingPreview[]}
          onRate={(value) => {
            playAnswerSound(value >= 3);
            const label =
              (previews as readonly RatingPreview[]).find((entry) => entry.rating === value)
                ?.label ?? '';
            setApplied({ rating: value, label });
            rate(value);
          }}
        />
      );
    }
    if (feedback) {
      return <Button label="Continue" icon="arrow-right" onPress={() => next()} />;
    }
    if (step.kind === 'intro') {
      return (
        <Button
          label={session.revealed ? 'Continue' : 'Show meaning'}
          icon={session.revealed ? 'arrow-right' : 'eye'}
          onPress={advance}
        />
      );
    }
    if (step.kind === 'rate') {
      return <Button label="Show answer" icon="eye" onPress={reveal} />;
    }
    // A choice is answered in its own row, and a matching round advances itself.
    // The action stays in the same slot, disabled, so the button does not jump
    // into existence when the engine answers.
    return <Button label="Continue" icon="arrow-right" onPress={() => undefined} disabled />;
  })();

  // The session's standing promise, kept in the dock where it has always been
  // — now in reserved space, so it can never push the action. A lesson and a
  // scheduled review carry none: 4.4.1 removed the review line, and the
  // rating buttons already show the next interval for each answer.
  const promise =
    session.kind === 'lesson' || session.kind === 'review'
      ? undefined
      : 'Practice never changes your review schedule.';

  const dock = (
    <SessionDock
      notice={dockNotice ? <StorageNotice variant="dock" /> : undefined}
      note={
        typeof note === 'string' ? (
          <AppText variant="caption" tone="tertiary" align="center" numberOfLines={2}>
            {note}
          </AppText>
        ) : (
          note
        )
      }
      noteAlert={Boolean(feedback) && step.kind !== 'choice' && step.kind !== 'match'}
      action={action}
      // A rating step reserves the grid it is about to show, so the note keeps
      // its place when the reveal replaces one button with four tiles.
      actionMinHeight={step.kind === 'rate' ? ratings.reserved : undefined}
      // A revealed rating card has nothing to say above its rating row, so its
      // note slot collapses and the card takes that room (5.0.7). Every other
      // step keeps the slot, because that is where its verdict or guidance
      // lands.
      // A row needs the slot even on a revealed rating card, whose note would
      // otherwise collapse: the row is the one thing that must not float.
      reserveNote={dockNotice || !(step.kind === 'rate' && session.revealed)}
      // A typed step keeps its action in the stage; the dock then holds only
      // the note and the promise, which is the room the keyboard does not take.
      compact={isTypedStep}
      promise={
        promise ? (
          <AppText variant="caption" tone="tertiary" align="center">
            {promise}
          </AppText>
        ) : undefined
      }
      maxWidth={SESSION_MAX_WIDTH}
    />
  );

  /**
   * The body does not scroll; the card inside it does.
   *
   * That is the difference between a card that *fills* the content area and a
   * card that merely sits in a column that happens to be tall: inside the
   * shell's scroll view the content grows with its children, so a flex child
   * has no bounded height to fill and an internal scroll never engages. With a
   * non-scrolling body the shell hands the session exactly the space between
   * the app bar and the reserved dock, and the vocabulary card takes it. The
   * other exercises keep a scroll region of their own, so a long option or a
   * 200% text size is still reachable.
   */
  const stage = (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        maxWidth: SESSION_MAX_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: spacing.screen,
        paddingTop: 8,
        paddingBottom: 12,
        gap: 12,
      }}
    >
        <View style={{ gap: 6 }} testID="session-progress">
          {/*
           * One row, one line (5.0.7).
           *
           * The kind and scope, the restored marker and the counter were three
           * boxes of three heights: the marker carried chip padding, so it stood
           * 10 px taller than the captions and its text sat lower than theirs,
           * and the row itself had no vertical rule, so nothing agreed. They are
           * now three caption lines on one centre line with one gap between
           * them, and the marker is a wash behind its own text rather than a
           * taller chip.
           *
           * The row never wraps. The label takes the squeeze and truncates with
           * an ellipsis, while the counter keeps its width, so "10 of 34" is
           * whole at 320 px and the header stays one line.
           */}
          <View
            testID="session-headline"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              // At large text there is no one line to keep: the words are the
              // content, so the row is allowed to take the next line instead of
              // cutting them off (WCAG 1.4.4). At every normal size it is one
              // line, and the scope shortens.
              flexWrap: largeText ? 'wrap' : 'nowrap',
            }}
          >
            {/* "Scheduled review · A1" says what state the session is in and
                what it is studying (C12, B6), and the result screen prints the
                same scope from the same helper. */}
            <View
              style={{
                flex: 1,
                minWidth: 0,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                flexWrap: largeText ? 'wrap' : 'nowrap',
              }}
            >
              <AppText
                testID="session-kind"
                variant="caption"
                tone="tertiary"
                numberOfLines={largeText ? undefined : 1}
                // The kind keeps its words where it can: the scope gives way
                // first, so the row reads "Scheduled review · All le…" rather
                // than cutting the name of the run.
                style={{ flexShrink: largeText ? 1 : 0 }}
              >
                {session.kind === 'lesson'
                  ? 'Lesson session'
                  : session.kind === 'review'
                    ? 'Scheduled review'
                    : 'Practice session'}
              </AppText>
              <AppText variant="caption" tone="tertiary" style={{ flexShrink: 0 }}>
                ·
              </AppText>
              <AppText
                testID="session-scope"
                variant="caption"
                tone="muted"
                numberOfLines={largeText ? undefined : 1}
                style={{ flexShrink: 1 }}
              >
                {scope}
              </AppText>
            </View>
            {/* Restoration is a real state, so it says so once — beside the
                progress it describes, not in a row of chips over the card. */}
            {resumed ? (
              <View
                testID="session-resumed"
                style={{
                  backgroundColor: fills.tile,
                  borderRadius: radii.pill,
                  paddingHorizontal: 8,
                  justifyContent: 'center',
                }}
              >
                <AppText
                  variant="caption"
                  weight="semibold"
                  tone="muted"
                  numberOfLines={largeText ? undefined : 1}
                >
                  Resumed
                </AppText>
              </View>
            ) : null}
            <AppText
              testID="session-count"
              variant="caption"
              tone="tertiary"
              numberOfLines={largeText ? undefined : 1}
              style={{ flexShrink: 0 }}
            >
              {session.done} of {session.total}
            </AppText>
          </View>
          <Meter value={progress} label={`Session progress: ${session.done} of ${session.total} steps`} />
        </View>

        {actionError ? (
          <AppText variant="caption" tone="tertiary" align="center">
            {engineMessage(actionError)}
          </AppText>
        ) : null}

        <View style={{ flex: 1, minHeight: 0, gap: 12 }}>
          {/*
           * The kind of session is already in the progress line above, and the
           * card names its own word. This row used to repeat both as up to three
           * chips on every step; only the word's level stays, for the exercises
           * whose prompt is a sentence rather than a card.
           */}
          {!isVocabStep ? (
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <LevelBadge code={word.level} />
            </View>
          ) : null}

          {isVocabStep ? (
            <StepView
              step={step}
              word={word}
              revealed={session.revealed}
              feedback={feedback}
              typed={typed}
              setTyped={setTyped}
              inputRef={inputRef}
              saved={state.bookmarks.includes(word.id)}
              onSave={() => toggleBookmark(word.id)}
              onChoose={choose}
              onSubmitText={submitText}
              onContinue={() => next()}
              onTypedFocus={showTypedBlock}
              memory={memory}
              onMatch={match}
              speechRate={state.prefs.speechRate}
            />
          ) : (
            <ScrollView
              // This is the screen's scroll region: the shell no longer supplies
              // one for the session, so the body that scrolls is this one.
              testID="screen-scroll"
              ref={stageScroll}
              style={{ flex: 1 }}
              contentContainerStyle={{ flexGrow: 1, gap: 12 }}
              // Reachable and scrollable from the keyboard: the body no longer
              // rides on the shell's scroll view, so it has to declare itself.
              focusable
              showsVerticalScrollIndicator={false}
            >
              <StepView
                step={step}
                word={word}
                revealed={session.revealed}
                feedback={feedback}
                typed={typed}
                setTyped={setTyped}
                inputRef={inputRef}
                saved={state.bookmarks.includes(word.id)}
                onSave={() => toggleBookmark(word.id)}
                onChoose={choose}
                onSubmitText={submitText}
                onContinue={() => next()}
                onTypedFocus={showTypedBlock}
                memory={memory}
                onMatch={match}
                speechRate={state.prefs.speechRate}
              />
            </ScrollView>
          )}
        </View>
    </View>
  );

  return (
    <>
      <Screen
        scroll={false}
        header={header}
        footer={dock}
        edges={['top', 'bottom', 'left', 'right']}
        keyboardAware
        backgroundInert={exitOpen}
      >
        {stage}
      </Screen>
      <BottomSheetModal
        visible={exitOpen}
        onClose={() => setExitOpen(false)}
        title={exitCopy.title}
        subtitle={exitCopy.body}
        compact
      >
        <View style={{ gap: 10 }}>
          {/* The safe control comes first for the one case that loses work, so
              the destructive button is never the one under the thumb or the
              first in the tab order. */}
          <Button
            label={exitCopy.keep}
            variant="secondary"
            onPress={() => setExitOpen(false)}
          />
          <Button
            label={exitCopy.confirm}
            destructive={exitCopy.destructive}
            onPress={() => {
              setExitOpen(false);
              closeSession();
            }}
          />
        </View>
      </BottomSheetModal>
    </>
  );
}

/**
 * The dock's verdict line for a typed answer.
 *
 * It says the outcome and, for spelling, the word that was expected. It never
 * repeats a cloze answer: that one is written into the sentence itself. The
 * line is the result of the answer, so it is announced as one.
 */
function VerdictLine({
  label,
  detail,
  tone,
  icon,
}: {
  label: string;
  detail?: string;
  tone: 'success' | 'warning';
  icon: React.ReactNode;
}) {
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        flexWrap: 'wrap',
      }}
    >
      {icon}
      <AppText variant="caption" weight="semibold" tone={tone}>
        {label}
      </AppText>
      {detail ? (
        <AppText variant="caption" tone="tertiary" numberOfLines={1} style={{ flexShrink: 1 }}>
          · {detail}
        </AppText>
      ) : null}
    </View>
  );
}

function StepView({
  step,
  word,
  revealed,
  feedback,
  typed,
  setTyped,
  inputRef,
  saved,
  onSave,
  onChoose,
  onSubmitText,
  onContinue,
  onTypedFocus,
  memory,
  onMatch,
  speechRate,
}: {
  step: NonNullable<ReturnType<typeof currentStep>>;
  word: NonNullable<ReturnType<typeof stepWord>>;
  revealed: boolean;
  feedback: { correct: boolean; chosen: string; expected: string } | null;
  typed: string;
  setTyped: (value: string) => void;
  inputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  saved: boolean;
  onSave: () => void;
  onChoose: (id: string) => void;
  onSubmitText: () => void;
  onContinue: () => void;
  memory?: EngineRecord;
  onMatch: (taps: MatchTap[]) => void;
  /** Scrolls the field's own block into view when a typed step takes focus. */
  onTypedFocus: () => void;
  /** The learner's configured English rate, for the card's three audio controls. */
  speechRate?: number;
}) {
  if (step.kind === 'intro' || step.kind === 'rate') {
    return (
      <VocabCard
        word={word}
        revealed={revealed}
        memory={memory}
        saved={saved}
        onSave={onSave}
        rate={speechRate}
      />
    );
  }

  if (step.kind === 'choice') {
    const promptPersian = step.direction === 'fa-en';
    return (
      <View testID="choice-step" style={{ flex: 1, minHeight: 0, gap: spacing.gutter }}>
        <Pane testID="choice-prompt" tone="scene" style={{ gap: spacing.gutter, alignItems: 'center' }}>
          {/* No instruction line above the prompt: the word and the four
              answers already say what the step asks, and the label was struck
              from the design. Both directions drop it. */}
          {step.audio ? (
            <ListeningPrompt text={word.en} />
          ) : promptPersian ? (
            <AppText variant="title" language="fa" align="center" style={{ alignSelf: 'stretch' }}>
              {step.prompt}
            </AppText>
          ) : (
            <AppText
              variant="display"
              // The app bar already carries the page's h1 (the session title).
              headingLevel={2}
              language="en"
              align="center"
              style={{ letterSpacing: -1, alignSelf: 'stretch' }}
            >
              {step.prompt}
            </AppText>
          )}
        </Pane>

        {/* The grid takes the rest of the flexible area, so the last option
            ends where the dock begins. Its tiles keep their own heights: the
            grid's height is set by the shell, not by the feedback. */}
        <View
          testID="choice-options"
          accessibilityRole="radiogroup"
          accessibilityLabel="Answer options"
          style={{ flex: 1, flexDirection: 'column', gap: spacing.row, alignItems: 'stretch' }}
        >
          {step.options.map((option, index) => {
            const state: AnswerTileState =
              feedback === null
                ? 'idle'
                : option.correct
                  ? 'correct'
                  : option.id === feedback.chosen || option.text === feedback.chosen
                    ? 'wrong'
                    : 'dim';
            return (
              <AnswerTile
                key={option.id}
                index={index}
                text={option.text}
                language={step.direction === 'en-fa' ? 'fa' : 'en'}
                state={state}
                disabled={feedback !== null}
                onPress={() => onChoose(option.id)}
                testID={`answer-tile-${index + 1}`}
              />
            );
          })}
        </View>
      </View>
    );
  }

  if (step.kind === 'spell' || step.kind === 'cloze') {
    return (
      <View style={{ gap: 14 }}>
        <Pane tone="scene" style={{ gap: 10 }}>
          <Eyebrow>{step.kind === 'spell' ? 'Type the English word' : 'Fill in the blank'}</Eyebrow>
          {step.kind === 'spell' ? (
            <>
              <AppText variant="title" language="fa" style={{ textAlign: 'left' }}>
                {step.prompt}
              </AppText>
              {/* The letter hint is a hint: bold, so it never reads as part of
                  the Persian prompt above it. */}
              <AppText variant="bodySm" weight="bold" tone="tertiary" style={{ textAlign: 'left' }}>
                {step.hint}
              </AppText>
            </>
          ) : (
            <>
              {/* The sentence keeps one body of text. Before submission the blank
                  is a blank; after it, the correct word is written straight into
                  the same line — right answer or wrong — in the success colour
                  with a semibold run, and never in a second card. */}
              <AppText
                testID="cloze-prompt"
                variant="bodyLg"
                language="en"
                style={{ lineHeight: typography.bodyLg.lineHeight }}
              >
                {step.before}
                {feedback ? (
                  <AppText
                    testID="cloze-reveal"
                    variant="bodyLg"
                    language="en"
                    weight="semibold"
                    tone="success"
                  >
                    {step.answer}
                  </AppText>
                ) : (
                  <AppText
                    testID="cloze-blank"
                    variant="bodyLg"
                    tone="tertiary"
                    aria-hidden
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    {' ________ '}
                  </AppText>
                )}
                {step.after}
              </AppText>
              <AppText variant="bodySm" tone="muted" language="fa" style={{ textAlign: 'left' }}>
                {step.hint}
              </AppText>
            </>
          )}
        </Pane>
        <TextInput
          ref={inputRef}
          testID="answer-input"
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => (feedback ? onContinue() : onSubmitText())}
          onFocus={onTypedFocus}
          editable={!feedback}
          // One English word: no autocapitalisation, no autocorrect, no spell
          // check, and the phone's return key says what the app does with it.
          enterKeyHint="done"
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          placeholder={step.kind === 'spell' ? 'Type the word' : 'Missing word'}
          placeholderTextColor={colors.outline}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={
            feedback
              ? `Your answer: ${typed || 'empty'}. ${feedback.correct ? 'Correct' : 'Not quite'}`
              : 'Your answer in English'
          }
          style={{
            minHeight: 52,
            borderRadius: radii.control,
            backgroundColor: feedback
              ? feedback.correct
                ? colors.successSoft
                : colors.errorSoft
              : fills.control,
            color: colors.onSurface,
            paddingHorizontal: 14,
            fontSize: typography.bodyLg.fontSize,
          }}
        />
        {/* The action sits under the field it acts on, inside the same scroll
            region, so a keyboard can never cover it (A2). After the check the
            same control becomes Continue: the learner's finger stays put. */}
        <View style={{ gap: 6 }}>
          {feedback ? (
            <Button label="Continue" icon="arrow-right" onPress={onContinue} />
          ) : (
            <Button
              label="Check answer"
              icon="check"
              onPress={onSubmitText}
              disabled={!typed.trim()}
            />
          )}
          <AppText variant="caption" tone="tertiary" align="center">
            {feedback
              ? 'Press the return key to go on.'
              : 'Press the return key when you are done.'}
          </AppText>
        </View>
      </View>
    );
  }

  return <MatchStep step={step} disabled={feedback !== null} onSubmit={onMatch} />;
}

function MatchStep({
  step,
  disabled,
  onSubmit,
}: {
  step: Extract<NonNullable<ReturnType<typeof currentStep>>, { kind: 'match' }>;
  disabled: boolean;
  onSubmit: (taps: MatchTap[]) => void;
}) {
  const [selectedEn, setSelectedEn] = useState<string | null>(null);
  const [selectedFa, setSelectedFa] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrong, setWrong] = useState<string[]>([]);
  // Every join the learner made, in order. The engine replays these; the screen
  // no longer tells it which pairs were "correct" (STAB-020).
  const taps = useRef<MatchTap[]>([]);
  const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearWrongTimer = () => {
    if (wrongTimer.current !== null) {
      clearTimeout(wrongTimer.current);
      wrongTimer.current = null;
    }
  };

  useEffect(() => {
    clearWrongTimer();
    setSelectedEn(null);
    setSelectedFa(null);
    setMatched([]);
    setWrong([]);
    taps.current = [];
    return clearWrongTimer;
  }, [step]);

  const english = useMemo(() => [...step.pairs].sort((a, b) => a.en.localeCompare(b.en)), [step.pairs]);
  const persian = useMemo(() => [...step.pairs].sort((a, b) => a.id.localeCompare(b.id)), [step.pairs]);

  const pick = (side: 'en' | 'fa', id: string) => {
    if (disabled || matched.includes(id)) return;
    // A new tap supersedes the error state: the flash is cosmetic, and letting
    // its timer run while the learner keeps going meant the previous wrong side
    // was still selected, so the next tap joined the new word to the stale one
    // and the round could never complete (STAB-020 follow-up).
    clearWrongTimer();
    setWrong([]);
    taps.current.push({ side, pairId: id });
    const nextEn = side === 'en' ? id : selectedEn;
    const nextFa = side === 'fa' ? id : selectedFa;
    if (side === 'en') setSelectedEn(id);
    else setSelectedFa(id);
    if (nextEn && nextFa) {
      if (nextEn === nextFa) {
        const nextMatched = [...matched, nextEn];
        setMatched(nextMatched);
        setSelectedEn(null);
        setSelectedFa(null);
        if (nextMatched.length === step.pairs.length) {
          clearWrongTimer();
          onSubmit([...taps.current]);
        }
      } else {
        // Clear both sides at once, so the next tap starts a fresh pair and the
        // 520 ms timer only owns the red flash.
        setWrong([nextEn, nextFa]);
        setSelectedEn(null);
        setSelectedFa(null);
        wrongTimer.current = setTimeout(() => {
          wrongTimer.current = null;
          setWrong([]);
        }, 520);
      }
    }
  };

  const cell = (side: 'en' | 'fa', id: string, text: string) => {
    const isMatched = matched.includes(id);
    const selected = side === 'en' ? selectedEn === id : selectedFa === id;
    const isWrong = wrong.includes(id);
    return (
      <HapticPressable
        key={`${side}-${id}`}
        intent="answer.select"
        onPress={() => pick(side, id)}
        disabled={isMatched || disabled}
        accessibilityRole="button"
        accessibilityLabel={text}
        aria-pressed={selected}
        testID={`match-${side}-${id}`}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: 48,
          borderRadius: radii.control,
          paddingHorizontal: 8,
          paddingVertical: 8,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isMatched
            ? colors.successSoft
            : isWrong
              ? colors.errorSoft
              : selected
                ? colors.accentActive
                : fills.control,
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <AppText variant="bodySm" weight="medium" language={side === 'fa' ? 'fa' : 'en'} align="center">
          {text}
        </AppText>
      </HapticPressable>
    );
  };

  return (
    <View style={{ gap: 12 }} testID="match-step">
      <Pane tone="scene" style={{ gap: 4 }}>
        <Eyebrow>Match the pairs</Eyebrow>
        <AppText variant="bodySm" tone="muted">
          {matched.length} of {step.pairs.length} matched. Tap a word, then its meaning.
        </AppText>
      </Pane>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, gap: 8 }}>{english.map((pair) => cell('en', pair.id, pair.en))}</View>
        <View style={{ flex: 1, gap: 8 }}>{persian.map((pair) => cell('fa', pair.id, pair.fa))}</View>
      </View>
    </View>
  );
}

function SessionSkeleton() {
  const { width } = useWindowDimensions();
  return (
    <Screen
      scroll={false}
      edges={['top', 'bottom', 'left', 'right']}
      header={
        <PageHeader
          title="Session"
          leading={
            <SkeletonGroup label="Loading session header">
              <SkeletonBlock width={44} height={44} radius={22} />
            </SkeletonGroup>
          }
          maxWidth={SESSION_MAX_WIDTH}
        />
      }
      footer={
        <SessionDock
          note={<SkeletonBlock width="60%" height={14} radius={5} />}
          action={
            <SkeletonGroup label="Loading session controls">
              <SkeletonBlock height={52} radius={14} />
            </SkeletonGroup>
          }
          promise={<SkeletonBlock width="74%" height={12} radius={5} />}
          maxWidth={SESSION_MAX_WIDTH}
        />
      }
    >
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: SESSION_MAX_WIDTH,
          alignSelf: 'center',
          paddingHorizontal: spacing.screen,
          paddingTop: 8,
          gap: 12,
          paddingBottom: 12,
        }}
      >
        <SkeletonGroup label="Loading session" gap={12}>
          <View style={{ gap: 6 }}>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
            >
              <SkeletonBlock width={104} height={18} radius={5} />
              <SkeletonBlock width={42} height={18} radius={5} />
            </View>
            <SkeletonBlock height={8} radius={999} />
          </View>

          <View style={{ flex: 1, gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <SkeletonBlock width={36} height={24} radius={9} />
              <SkeletonBlock width={72} height={24} radius={999} />
            </View>
            <Pane tone="scene" style={{ gap: 14, minHeight: 236 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <SkeletonBlock width={78} height={14} radius={5} />
                <View style={{ flexDirection: 'row', gap: 2 }}>
                  <SkeletonBlock width={32} height={32} radius={999} />
                  <SkeletonBlock width={32} height={32} radius={999} />
                </View>
              </View>
              <SkeletonBlock width="64%" height={52} radius={10} />
              <SkeletonText lines={width >= 700 ? 2 : 3} lineHeight={12} gap={6} />
            </Pane>
          </View>
        </SkeletonGroup>
      </View>
    </Screen>
  );
}
