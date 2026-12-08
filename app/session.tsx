import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native';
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
import { previewsFor } from '../services/memory-engin/live';
import { formatDueIn } from '../services/engines/memory';
import type { Memory, Rating } from '../services/engines/types';
import {
  AppText,
  AudioButton,
  Button,
  Eyebrow,
  HeaderIcon,
  LevelBadge,
  MaterialIcons,
  Meter,
  Pane,
  SavedButton,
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
import { RatingButtons, type RatingPreview } from '../components/RatingButtons';
import { HapticPressable } from '../components/haptics/HapticPressable';
import { deliverInteraction } from '../services/interaction-runtime';
import { PageHeader } from '../components/v3/PageHeader';
import { heights, spacing, typography } from '../theme/tokens';

function feedbackDetail(
  step: NonNullable<ReturnType<typeof currentStep>>,
  word: NonNullable<ReturnType<typeof stepWord>>,
  feedback: { correct: boolean; chosen: string; expected: string }
): string {
  const expected = expectedAnswer(step);
  if (step.kind !== 'choice') {
    return `${word.en} — ${word.fa}${
      !feedback.correct && expected ? ` · answer: ${expected}` : ''
    }`;
  }
  // For reverse choices the chosen text is the English side; do not print the
  // same word twice as both prompt and answer.
  const prompt = step.direction === 'fa-en' ? word.fa : word.en;
  const chosen = feedback.chosen || (step.direction === 'fa-en' ? word.en : word.fa);
  return `${prompt} — ${chosen}${
    !feedback.correct && expected && expected !== feedback.chosen
      ? ` · answer: ${expected}`
      : ''
  }`;
}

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
  const word = stepWord(step);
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
    () => (step ? previewsFor({ state, wordId: step.wordId, memory }) : []),
    [state, step, memory, schedulerReady]
  );
  const feedback = session?.feedback ?? null;
  // Answer cues are opt-in: only an explicit `true` plays, so a default profile
  // (and a stored profile without the field) stays silent.
  const soundEnabled = useSettingsStore((store) => store.settings.soundEnabled === true);
  const playAnswerSound = useAnswerSounds(soundEnabled);
  const lastFeedback = useRef(feedback);
  const [typed, setTyped] = useState('');
  // The store hydrates after the first render, so read the starting index when
  // the loaded session arrives; otherwise a reload always looks like index 0
  // and the “Resumed” marker never appears.
  const [startIndex, setStartIndex] = useState<number | null>(null);
  const [startDone, setStartDone] = useState<number | null>(null);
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
   * The X is "close this session", and for practice it means what it says: the
   * run ends here. Practice never writes the schedule and owns no progress, so
   * leaving it behind as an "active" session only blocked the next one — most
   * visibly the Review button, which then looked dead. A lesson or a scheduled
   * review keeps its answers (and its due-date work) and can be resumed.
   */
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
  const title =
    session.kind === 'review' ? 'Review' : session.kind === 'practice' ? session.label : session.label;

  const header = (
    <PageHeader
      title={title}
      leading={<HeaderIcon icon="close" label="Close session" onPress={closeSession} />}
      actions={
        session.kind === 'review' && session.undo.length > 0 ? (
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
            <MaterialIcons name="undo" size={iconSize.sm} color={colors.primary} />
            <AppText variant="bodySm" tone="accent" weight="semibold">
              Undo
            </AppText>
          </HapticPressable>
        ) : undefined
      }
      maxWidth={760}
    />
  );

  const footer = (
    <View
      testID="session-footer"
      style={{
        paddingHorizontal: spacing.screen,
        paddingTop: 12,
        paddingBottom: 24,
        backgroundColor: colors.surface,
        alignItems: 'center',
      }}
    >
      <View style={{ width: '100%', maxWidth: 760, gap: 10 }}>
        {/* Choice outcomes are written inside the option rows themselves. A
            fixed panel here grew by ~100px and pushed the fourth option under
            it on a phone — the one thing it must never cover. */}
        {feedback && step.kind !== 'choice' ? (
          <View
            accessibilityRole="alert"
            style={{
              backgroundColor: feedback.correct ? colors.successSoft : colors.warningSoft,
              borderRadius: radii.control,
              padding: 12,
              gap: 2,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <MaterialIcons
                name={feedback.correct ? 'check-circle' : 'error-outline'}
                size={iconSize.md}
                color={feedback.correct ? colors.success : colors.warning}
              />
              <AppText variant="body" weight="semibold" tone={feedback.correct ? 'success' : 'warning'}>
                {feedback.correct ? 'Correct' : 'Not quite'}
              </AppText>
            </View>
            <AppText variant="bodySm" tone="muted">
              {feedbackDetail(step, word, feedback)}
            </AppText>
          </View>
        ) : null}

        {actionError ? (
          <AppText variant="caption" tone="tertiary" align="center">
            {engineMessage(actionError)}
          </AppText>
        ) : null}

        {step.kind === 'rate' ? (
          session.revealed ? (
            <RatingButtons
              previews={previews as readonly RatingPreview[]}
              onRate={(value) => {
                playAnswerSound(value >= 3);
                rate(value);
              }}
            />
          ) : (
            <Button label="Show answer" icon="visibility" onPress={reveal} />
          )
        ) : feedback ? (
          <Button label="Continue" icon="arrow-forward" onPress={() => next()} />
        ) : step.kind === 'intro' ? (
          <Button
            label={session.revealed ? 'Continue' : 'Show meaning'}
            icon={session.revealed ? 'arrow-forward' : 'visibility'}
            onPress={advance}
          />
        ) : step.kind === 'choice' ? (
          <AppText variant="caption" tone="tertiary" align="center">
            Choose one answer. Keys 1–4 work too.
          </AppText>
        ) : step.kind === 'match' ? (
          <AppText variant="caption" tone="tertiary" align="center">
            Match all four pairs to continue.
          </AppText>
        ) : (
          <Button label="Check answer" icon="check" onPress={submitText} disabled={!typed.trim()} />
        )}

        <AppText variant="caption" tone="tertiary" align="center">
          {session.kind === 'lesson'
            ? 'A lesson introduces a word, then asks you to recall it. Display alone never counts.'
            : session.kind === 'review'
              ? 'Your rating updates FSRS. Undo restores the previous schedule exactly.'
              : 'Practice never changes your review schedule.'}
        </AppText>
      </View>
    </View>
  );

  return (
    <Screen
      scroll
      fill
      gutter
      contentMaxWidth={760}
      header={header}
      footer={footer}
      edges={['top', 'left', 'right']}
    >
      <View
        style={{
          flex: 1,
          paddingTop: 12,
          gap: 14,
          paddingBottom: 20,
        }}
      >
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <AppText variant="caption" tone="tertiary" numberOfLines={1} style={{ flex: 1 }}>
              {session.kind === 'lesson' ? 'Lesson session' : session.kind === 'review' ? 'Scheduled review' : 'Practice session'}
            </AppText>
            <AppText variant="caption" tone="tertiary">
              {session.done} of {session.total}
            </AppText>
          </View>
          <Meter value={progress} label={`Session progress: ${session.done} of ${session.total} steps`} />
        </View>

        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            gap: 14,
          }}
        >
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <LevelBadge code={word.level} />
            {session.kind === 'practice' ? <Tag tone="accent">Practice</Tag> : null}
            {session.kind === 'review' ? <Tag tone="accent">Scheduled</Tag> : null}
            {resumed ? <Tag>Resumed</Tag> : null}
          </View>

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
            onContinue={advance}
            memory={memory}
            onMatch={match}
          />
        </View>
      </View>
    </Screen>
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
  memory?: Memory;
  onMatch: (taps: MatchTap[]) => void;
}) {
  // The failure is drawn below the action row instead of floating over the
  // word: automatic playback fails often enough that obscuring the card would
  // make the exercise unreadable.
  const [speechError, setSpeechError] = useState<string | null>(null);
  useEffect(() => {
    setSpeechError(null);
  }, [word.id, step.kind]);

  if (step.kind === 'intro' || step.kind === 'rate') {
    return (
      <Pane tone="scene" style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Eyebrow>{step.kind === 'intro' ? 'New word' : 'Due now'}</Eyebrow>
          <View style={{ flexDirection: 'row', gap: 2 }}>
            <AudioButton
              text={word.en}
              backText={word.fa}
              small
              auto
              onError={setSpeechError}
            />
            <SavedButton saved={saved} onPress={onSave} />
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
        <AppText variant="display" headingLevel={1} language="en" style={{ letterSpacing: -1 }}>
          {word.en}
        </AppText>
        {revealed ? (
          <View style={{ gap: 12 }}>
            <AppText variant="title" language="fa" tone="default" style={{ textAlign: 'left' }}>
              {word.fa}
            </AppText>
            {word.example ? (
              <AppText variant="body" tone="muted">
                “{word.example}”
              </AppText>
            ) : null}
            {step.kind === 'rate' && memory ? (
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Tag>{memory.reps} reviews</Tag>
                <Tag>{memory.state}</Tag>
                {memory.lapses > 0 ? <Tag tone="warning">{memory.lapses} lapses</Tag> : null}
                <Tag>Due {formatDueIn(memory.due)}</Tag>
              </View>
            ) : (
              <Tag>Introduced now</Tag>
            )}
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <View style={{ height: 10, width: '70%', borderRadius: radii.pill, backgroundColor: fills.tile }} />
            <View style={{ height: 10, width: '44%', borderRadius: radii.pill, backgroundColor: fills.tile }} />
            <AppText variant="bodySm" tone="tertiary" style={{ marginTop: 6 }}>
              {step.kind === 'intro'
                ? 'Meaning hidden — read the word, then reveal.'
                : 'Say the meaning to yourself, then reveal. Rating an unrevealed answer would be guessing.'}
            </AppText>
          </View>
        )}
      </Pane>
    );
  }

  if (step.kind === 'choice') {
    const promptPersian = step.direction === 'fa-en';
    return (
      <View style={{ flex: 1, gap: spacing.gutter }}>
        <Pane testID="choice-prompt" tone="scene" style={{ gap: spacing.gutter, alignItems: 'center' }}>
          <View style={{ alignSelf: 'stretch', alignItems: 'center' }}>
            <Eyebrow>
              {step.audio
                ? 'Listen, then choose the meaning'
                : promptPersian
                  ? 'Choose the English word'
                  : 'Choose the Persian meaning'}
            </Eyebrow>
          </View>
          {step.audio ? (
            <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8, alignSelf: 'stretch' }}>
              <AudioButton text={word.en} label="Play the word" auto onError={setSpeechError} />
              <AppText variant="bodySm" tone="tertiary">
                Audio only — the word is hidden.
              </AppText>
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
            </View>
          ) : promptPersian ? (
            <AppText variant="title" language="fa" align="center" style={{ alignSelf: 'stretch' }}>
              {step.prompt}
            </AppText>
          ) : (
            <AppText
              variant="display"
              headingLevel={1}
              language="en"
              align="center"
              style={{ letterSpacing: -1, alignSelf: 'stretch' }}
            >
              {step.prompt}
            </AppText>
          )}
        </Pane>
        <View
          testID="choice-options"
          accessibilityRole="radiogroup"
          accessibilityLabel="Answer options"
          style={{
            flex: 1,
            flexDirection: 'column',
            gap: spacing.row,
            alignItems: 'stretch',
          }}
        >
          {step.options.map((option, index) => {
            const state =
              feedback === null
                ? 'idle'
                : option.correct
                  ? 'correct'
                  : option.id === feedback.chosen || option.text === feedback.chosen
                    ? 'wrong'
                    : 'dim';
            const outcome =
              state === 'correct' ? 'Correct' : state === 'wrong' ? 'Not quite' : null;
            const bg =
              state === 'correct'
                ? colors.successSoft
                : state === 'wrong'
                  ? colors.errorSoft
                  : fills.control;
            return (
              <HapticPressable
                key={option.id}
                intent="answer.select"
                onPress={() => onChoose(option.id)}
                disabled={feedback !== null}
                accessibilityRole="radio"
                accessibilityState={{ disabled: feedback !== null }}
                aria-checked={
                  feedback !== null &&
                  (option.id === feedback.chosen || option.text === feedback.chosen)
                }
                accessibilityLabel={`${index + 1}. ${option.text}${outcome ? ` — ${outcome}` : ''}`}
                style={({ pressed }) => ({
                  flex: 1,
                  width: '100%',
                  minHeight: heights.hit,
                  borderRadius: radii.control,
                  backgroundColor: bg,
                  paddingHorizontal: spacing.row,
                  paddingVertical: spacing.gutter,
                  justifyContent: 'center',
                  opacity: state === 'dim' ? 0.55 : pressed ? 0.8 : 1,
                })}
              >
                <View
                  style={{
                    flex: 1,
                    width: '100%',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.gutter,
                  }}
                >
                  <View
                    testID="choice-number"
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: radii.pill,
                      backgroundColor: fills.tile,
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {outcome ? (
                      <MaterialIcons
                        name={state === 'correct' ? 'check' : 'close'}
                        size={iconSize.sm}
                        color={state === 'correct' ? colors.success : colors.warning}
                      />
                    ) : (
                      <AppText variant="caption" tone="tertiary">
                        {index + 1}
                      </AppText>
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText
                      variant="body"
                      weight="medium"
                      align="center"
                      language={step.direction === 'en-fa' ? 'fa' : 'en'}
                    >
                      {option.text}
                    </AppText>
                    {outcome ? (
                      /* Same tokens as the rest of Nocturne Focus: the verdict
                         sits in the row it belongs to, where nothing can cover
                         another option. Announced as the result of the answer. */
                      <AppText
                        variant="caption"
                        weight="semibold"
                        align="center"
                        tone={state === 'correct' ? 'success' : 'warning'}
                        accessibilityRole="alert"
                      >
                        {outcome}
                      </AppText>
                    ) : null}
                  </View>
                  {/* Balances the badge column so the answer stays centered in the row. */}
                  <View aria-hidden style={{ width: 24, height: 24, flexShrink: 0 }} />
                </View>
              </HapticPressable>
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
              <AppText variant="bodySm" tone="tertiary" style={{ textAlign: 'left' }}>
                {step.hint}
              </AppText>
            </>
          ) : (
            <>
              <AppText variant="bodyLg" language="en" style={{ lineHeight: typography.headline.lineHeight }}>
                {step.before}
                <AppText variant="bodyLg" tone="accent">
                  {' ________ '}
                </AppText>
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
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => (feedback ? onContinue() : onSubmitText())}
          editable={!feedback}
          placeholder={step.kind === 'spell' ? 'Type the word' : 'Missing word'}
          placeholderTextColor={colors.outline}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Your answer in English"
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
        {feedback ? (
          <Pane tone="inset" style={{ gap: 2 }}>
            <AppText variant="caption" tone="tertiary">
              {step.kind === 'spell' ? 'Correct spelling' : 'The sentence reads'}
            </AppText>
            <AppText variant="body" language="en">
              {step.kind === 'spell'
                ? word.en
                : `${step.before}${step.answer}${step.after}`}
            </AppText>
          </Pane>
        ) : null}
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
      <Pressable
        key={`${side}-${id}`}
        onPress={() => pick(side, id)}
        disabled={isMatched || disabled}
        accessibilityRole="button"
        accessibilityLabel={text}
        aria-pressed={selected}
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
      </Pressable>
    );
  };

  return (
    <View style={{ gap: 12 }}>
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
      scroll
      fill
      gutter
      contentMaxWidth={760}
      edges={['top', 'left', 'right']}
      header={
        <PageHeader
          title="Session"
          leading={
            <SkeletonGroup label="Loading session header">
              <SkeletonBlock width={44} height={44} radius={22} />
            </SkeletonGroup>
          }
          maxWidth={760}
        />
      }
      footer={
        <View
          style={{
            paddingHorizontal: spacing.screen,
            paddingTop: 12,
            paddingBottom: 24,
            backgroundColor: colors.surface,
            alignItems: 'center',
          }}
        >
          <View style={{ width: '100%', maxWidth: 760, minHeight: 76 }}>
            <SkeletonGroup label="Loading session controls">
              <View style={{ gap: 10 }}>
                <SkeletonBlock height={56} radius={14} />
                <SkeletonText
                  lines={width >= 700 ? 1 : 2}
                  lineHeight={14}
                  gap={5}
                  lastLineWidth="70%"
                  style={{ alignSelf: 'center', width: '76%' }}
                />
              </View>
            </SkeletonGroup>
          </View>
        </View>
      }
    >
      <View style={{ flex: 1, paddingTop: 12, gap: 14, paddingBottom: 20 }}>
        <SkeletonGroup label="Loading session" gap={14}>
          <View style={{ gap: 6 }}>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
            >
              <SkeletonBlock width={104} height={18} radius={5} />
              <SkeletonBlock width={42} height={18} radius={5} />
            </View>
            <SkeletonBlock height={8} radius={999} />
          </View>

          <View
            style={{
              flex: 1,
              justifyContent: 'center',
              gap: 14,
            }}
          >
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
              <View style={{ gap: 8 }}>
                <SkeletonBlock width="70%" height={10} radius={999} />
                <SkeletonBlock width="44%" height={10} radius={999} />
              </View>
              <SkeletonText lines={width >= 700 ? 1 : 2} lineHeight={12} gap={6} />
            </Pane>
          </View>
        </SkeletonGroup>
      </View>
    </Screen>
  );
}
