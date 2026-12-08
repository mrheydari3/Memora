import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { HapticPressable } from '../../components/haptics/HapticPressable';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';
import { pushOnce } from '../../services/navigation';
import { useSettingsStore } from '../../store/useSettingsStore';
import { SessionConflict, type SessionConflictAction } from '../../components/SessionConflict';
import { LEVELS } from '../../services/engines/curriculum';
import { PRACTICE_LABELS } from '../../services/engines/exercises';
import { count, durationLabel, percent } from '../../services/engines/format';
import { overview } from '../../services/engines/stats';
import { weakWordIds } from '../../services/engines/session';
import type { LevelCode, PracticeMode } from '../../services/engines/types';
import {
  AppText,
  Button,
  Eyebrow,
  LevelBadge,
  MaterialIcons,
  Pane,
  Row,
  SectionTitle,
  Tag,
  V4Screen,
  colors,
  fills,
  iconSize,
  radii,
  useWide,
} from '../../components/v4';

const MODE_ICONS: Record<PracticeMode, React.ComponentProps<typeof MaterialIcons>['name']> = {
  quick: 'bolt',
  reverse: 'swap-horiz',
  spelling: 'keyboard',
  listening: 'volume-up',
  matching: 'grid-view',
  cloze: 'format-quote',
  speed: 'speed',
  difficult: 'error-outline',
  mixed: 'auto-awesome',
};

const MODES: PracticeMode[] = [
  'quick',
  'reverse',
  'spelling',
  'listening',
  'matching',
  'cloze',
  'speed',
  'difficult',
  'mixed',
];

const INSTRUCTIONS: Record<PracticeMode, string[]> = {
  quick: ['Read the English word.', 'Choose the Persian meaning.', 'Twelve questions, no timer.'],
  reverse: ['Read the Persian meaning.', 'Choose the English word.', 'Production practice is harder than recognition.'],
  spelling: ['Read the Persian meaning and the letter hint.', 'Type the English word exactly.', 'Case and punctuation are ignored.'],
  listening: ['Press play to hear the word.', 'Choose the meaning you heard.', 'Audio is generated on this device.'],
  matching: ['Tap an English word, then its Persian meaning.', 'Two rounds of four pairs.', 'A pair matched first time counts as correct.'],
  cloze: ['Read a real bundled example with one word missing.', 'Type the missing English word.', 'No invented sentences.'],
  speed: ['Six quick questions, no timer.', 'Answer at the pace that keeps you reading.', 'Speed is for fluency, never mastery.'],
  difficult: ['Words you lapsed or missed, in rotation.', 'Recognition and production alternate.', 'Needs at least four weak words.'],
  mixed: ['Recognition, production, spelling and sentences.', 'Chosen from your scope.', 'A short all-round warm-up.'],
};

export default function PracticeScreen() {
  const router = useRouter();
  const wide = useWide();
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const startPractice = useLearningStore((store) => store.startPractice);
  const discard = useLearningStore((store) => store.discard);
  const ttsEnabled = useSettingsStore((s) => s.settings.ttsEnabled);
  const [scope, setScope] = useState<LevelCode | 'ALL' | null>(null);
  const [conflict, setConflict] = useState<PracticeMode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const weakTotal = useMemo(() => weakWordIds(state, 60).length, [state]);
  const recent = state.practice.slice(-4).reverse();

  // Read the hydrated preference directly until the learner picks a scope.
  // A default `A1` state would win the first render and build the wrong pool.
  const activeScope = scope ?? state.prefs.level;

  const launch = (mode: PracticeMode) => {
    setNotice(null);
    if (startPractice(mode, activeScope)) {
      pushOnce(router, '/session');
      return;
    }
    setNotice(
      mode === 'difficult'
        ? 'Difficult Words needs at least four weak words. Miss a few in a lesson or review first.'
        : 'No exercises can be built for this mode and scope yet. Try another scope.'
    );
  };

  const begin = (mode: PracticeMode) => {
    // Listening plays the prompt through speech synthesis. With TTS off the
    // exercise cannot be performed at all, so the tile says so instead of
    // opening a screen whose only control is disabled (STAB-022).
    if (mode === 'listening' && !ttsEnabled) {
      setNotice('Listening practice needs Text-to-Speech. Turn it on in Settings → Audio, or pick another mode.');
      return;
    }
    if (state.session) {
      setConflict(mode);
      return;
    }
    launch(mode);
  };

  const resolveConflict = (action: SessionConflictAction) => {
    const mode = conflict;
    setConflict(null);
    if (!mode) return;
    if (action === 'resume') {
      pushOnce(router, '/session');
      return;
    }
    if (action === 'cancel') return;
    discard();
    if (action === 'start') launch(mode);
  };

  if (!loaded) {
    return (
      <V4Screen title="Practice" tabClearance>
        <AppText variant="body" tone="muted">
          Reading your practice history…
        </AppText>
      </V4Screen>
    );
  }

  return (
    <V4Screen
      title="Practice"
      tabClearance
      actions={<Tag>{count(weakTotal)} weak words</Tag>}
    >
      <View style={{ paddingTop: 8, gap: 20 }}>
        <Pane tone="scene" style={{ gap: 10 }}>
          <Eyebrow>Practice centre</Eyebrow>
          <AppText variant="title" headingLevel={2}>
            Choose an exercise
          </AppText>
          <AppText variant="bodySm" tone="muted">
            Practice never changes your review schedule. It builds fluency and surfaces the words
            worth reviewing next.
          </AppText>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Tag>{count(state.practice.length)} sessions recorded</Tag>
            {view.practiceAccuracy > 0 ? (
              <Tag>Practice accuracy {percent(view.practiceAccuracy)}</Tag>
            ) : (
              <Tag>No practice data yet</Tag>
            )}
            <Tag>{view.streak} day streak</Tag>
          </View>
        </Pane>

        <View style={{ gap: 8 }}>
          <SectionTitle meta="Applies to the mode you choose">Scope</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <ScopeChip label="All levels" active={activeScope === 'ALL'} onPress={() => setScope('ALL')} />
            {LEVELS.map((level) => (
              <ScopeChip
                key={level.code}
                label={level.code}
                active={activeScope === level.code}
                onPress={() => setScope(level.code)}
              />
            ))}
          </View>
        </View>

        {conflict && state.session ? (
          <SessionConflict session={state.session} onAction={resolveConflict} startLabel={`Start ${PRACTICE_LABELS[conflict].title}`} />
        ) : null}

        {notice ? (
          <View
            accessibilityRole="alert"
            style={{
              borderRadius: radii.control,
              padding: 12,
              backgroundColor: colors.warningSoft,
            }}
          >
            <AppText variant="bodySm" tone="warning">
              {notice}
            </AppText>
          </View>
        ) : null}

        <View style={{ gap: 10 }}>
          <SectionTitle meta={`${MODES.length} modes`}>Modes</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {MODES.map((mode) => {
              const meta = PRACTICE_LABELS[mode];
              const isWeak = mode === 'difficult';
              const needsSpeech = mode === 'listening' && !ttsEnabled;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  /* The mode title, blurb, scope and arrow are already visible. */
                  onPress={() => begin(mode)}
                  aria-disabled={needsSpeech || undefined}
                  style={({ pressed }) => ({
                    flexGrow: 1,
                    flexBasis: 250,
                    flexShrink: 0,
                    maxWidth: wide ? '48%' : '100%',
                    minWidth: 0,
                    minHeight: 44,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  <Pane style={{ gap: 10, minHeight: 150 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: radii.control,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: isWeak
                            ? colors.warningSoft
                            : colors.accentSoft,
                        }}
                      >
                        <MaterialIcons
                          name={MODE_ICONS[mode]}
                          size={iconSize.lg}
                          color={isWeak ? colors.warning : colors.primary}
                        />
                      </View>
                      {isWeak && weakTotal > 0 ? (
                        <Tag tone="warning">{weakTotal}</Tag>
                      ) : (
                        <MaterialIcons name="arrow-forward" size={iconSize.md} color={colors.outline} />
                      )}
                    </View>
                    <View style={{ gap: 3 }}>
                      <AppText variant="bodyLg" weight="semibold">
                        {meta.title}
                      </AppText>
                      <AppText variant="bodySm" tone="muted">
                        {meta.blurb}
                      </AppText>
                      {needsSpeech ? <Tag tone="warning">Needs Speech</Tag> : null}
                    </View>
                    <AppText variant="caption" tone="tertiary">
                      {activeScope === 'ALL' ? 'All levels' : activeScope} · {INSTRUCTIONS[mode][0]}
                    </AppText>
                  </Pane>
                </Pressable>
              );
            })}
          </View>
        </View>

        {recent.length > 0 ? (
          <View style={{ gap: 2 }}>
            <SectionTitle meta={`${state.practice.length} total`}>Recent sessions</SectionTitle>
            {recent.map((result) => (
              <Row
                key={result.id}
                icon={MODE_ICONS[result.mode]}
                title={PRACTICE_LABELS[result.mode]?.title ?? result.mode}
                subtitle={`${result.correct}/${result.total} correct · ${durationLabel(result.durationMs)}`}
                right={<Tag>{percent(result.correct / Math.max(1, result.total))}</Tag>}
              />
            ))}
          </View>
        ) : null}

        <Pane tone="inset" style={{ gap: 4 }}>
          <Eyebrow>How scoring works</Eyebrow>
          <AppText variant="bodySm" tone="muted">
            Practice answers are recorded as practice, never as reviews. FSRS is only updated by
            lessons and scheduled reviews. Every exercise is generated from the bundled curriculum;
            an ambiguous distractor is skipped rather than invented.
          </AppText>
        </Pane>
      </View>
    </V4Screen>
  );
}

function ScopeChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <HapticPressable
      intent="filter.toggle"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      style={({ pressed }) => ({
        minHeight: 44,
        minWidth: 56,
        paddingHorizontal: 14,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? colors.primary : fills.tile,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <AppText variant="bodySm" weight="semibold" tone={active ? 'onAccent' : 'muted'}>
        {label}
      </AppText>
    </HapticPressable>
  );
}
