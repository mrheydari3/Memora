import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { engineMessage, useLearningStore } from '../store/useLearningStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAnswerSounds } from '../hooks/useAnswerSounds';
import {
  currentStep,
  expectedAnswer,
  sessionProgress,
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
  Tag,
  colors,
  fills,
  iconSize,
  radii,
} from '../components/v4';
import { Screen } from '../components/Screen';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { RatingButtons, type RatingPreview } from '../components/RatingButtons';
import { HapticPressable } from '../components/haptics/HapticPressable';
import { AnswerTile, type AnswerTileState } from '../components/session/AnswerTile';
import { SessionDock } from '../components/session/SessionDock';
import { VocabCard } from '../components/session/VocabCard';
import { ListeningPrompt } from '../components/session/ListeningPrompt';
import { deliverInteraction } from '../services/interaction-runtime';
import { PageHeader } from '../components/v3/PageHeader';
import { spacing, typography } from '../theme/tokens';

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
  // Quick Recall shows the time spent on the current card, beside the title. It
  // is a readout, not a control: hidden from assistive tech so a ticking number
  // never interrupts the card, and the header's own row carries its box, so it
  // adds no touch target. It restarts for each card.
  const [cardSeconds, setCardSeconds] = useState(0);
  const cardTimer = session?.kind === 'practice' && session.mode === 'quick';
  const cardKey = session ? `${session.id}:${session.index}` : '';
  useEffect(() => {
    setCardSeconds(0);
    if (!cardTimer) return;
    const tick = setInterval(() => setCardSeconds((value) => value + 1), 1000);
    return () => clearInterval(tick);
  }, [cardKey, cardTimer]);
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
        confirm: 'End run',
        destructive: true,
      };
    }
    if (session?.kind === 'review') {
      const answers = session.done;
      return {
        label: 'Pause review',
        title: 'Pause this review?',
        body: `${answers} ${answers === 1 ? 'answer is' : 'answers are'} saved. Their next dates are already set. Today will offer Resume.`,
        confirm: 'Pause',
        destructive: false,
      };
    }
    return {
      label: 'Pause lesson',
      title: 'Pause this lesson?',
      body: 'Your answers are saved. Today will offer Resume.',
      confirm: 'Pause',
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
        rate(Number(event.key) as Rating);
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
  const cardClock = `${String(Math.floor(cardSeconds / 60)).padStart(2, '0')}:${String(
    cardSeconds % 60
  ).padStart(2, '0')}`;

  const header = (
    <PageHeader
      title={title}
      leading={
        <HeaderIcon icon="x" label={exitCopy.label} onPress={() => setExitOpen(true)} />
      }
      actions={
        cardTimer ? (
          <View
            testID="session-timer"
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <AppText variant="caption" tone="tertiary" style={{ fontVariant: ['tabular-nums'] }}>
              {cardClock}
            </AppText>
          </View>
        ) : session.kind === 'review' && session.undo.length > 0 ? (
          <HapticPressable
            intent="review.undo"
            onPress={undo}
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
  const note = (() => {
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
    if (step.kind === 'rate' && session.revealed) {
      return (
        <RatingButtons
          previews={previews as readonly RatingPreview[]}
          onRate={(value) => {
            playAnswerSound(value >= 3);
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
    if (step.kind === 'spell' || step.kind === 'cloze') {
      return (
        <Button
          label="Check answer"
          icon="check"
          onPress={submitText}
          disabled={!typed.trim()}
        />
      );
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
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <AppText variant="caption" tone="tertiary" numberOfLines={1} style={{ flex: 1 }}>
              {session.kind === 'lesson'
                ? 'Lesson session'
                : session.kind === 'review'
                  ? 'Scheduled review'
                  : 'Practice session'}
            </AppText>
            {/* Restoration is a real state, so it says so once — beside the
                progress it describes, not in a row of chips over the card. */}
            {resumed ? <Tag>Resumed</Tag> : null}
            <AppText variant="caption" tone="tertiary">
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
              memory={memory}
              onMatch={match}
              speechRate={state.prefs.speechRate}
            />
          ) : (
            <ScrollView
              // This is the screen's scroll region: the shell no longer supplies
              // one for the session, so the body that scrolls is this one.
              testID="screen-scroll"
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
          <Button
            label={exitCopy.confirm}
            destructive={exitCopy.destructive}
            onPress={() => {
              setExitOpen(false);
              closeSession();
            }}
          />
          <Button
            label="Keep going"
            variant="secondary"
            onPress={() => setExitOpen(false)}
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
          editable={!feedback}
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
