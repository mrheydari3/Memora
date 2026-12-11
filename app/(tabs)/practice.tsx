import { useEffect, useMemo, useState } from 'react';
import { Animated, View } from 'react-native';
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
  Eyebrow,
  Icon,
  Pane,
  Row,
  SectionTitle,
  Tag,
  V4Screen,
  colors,
  iconSize,
  radii,
  spacing,
  useWide,
} from '../../components/v4';
import { Chip } from '../../components/Chip';
import { HapticPressable } from '../../components/haptics/HapticPressable';
import { usePressFeedback } from '../../motion';
import { useRouteSkeletonTest } from '../../hooks/useRouteSkeletonTest';
import { useRouteHeroBox } from '../../components/RouteSkeletons';
import { PracticeSkeleton } from '../../components/RouteSkeletons';

const MODE_ICONS: Record<PracticeMode, React.ComponentProps<typeof Icon>['name']> = {
  quick: 'play',
  reverse: 'arrows-left-right',
  spelling: 'keyboard',
  listening: 'headphones',
  matching: 'squares-four',
  cloze: 'quotes',
  speed: 'timer',
  difficult: 'lightning',
  mixed: 'sparkle',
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

/**
 * Practice — nine modes, one scope, less furniture.
 *
 * The page said the scope three times per card: once in a caption, once in the
 * instruction list, and once behind a decorative arrow on every tile. The scope
 * is now one chip row above the modes and nowhere else, the arrow is gone, and
 * each card keeps one line: its opening instruction, which is the part a
 * learner needs before choosing. Titles, blurbs, modes and behaviour are
 * unchanged.
 */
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

  const skeletonForced = useRouteSkeletonTest();
  const heroBox = useRouteHeroBox('practice');

  if (!loaded || skeletonForced) {
    return <PracticeSkeleton />;
  }

  return (
    <V4Screen
      title="Practice"
      tabClearance
      actions={<Tag>{count(weakTotal)} to work on</Tag>}
    >
      <View style={{ paddingTop: 8, gap: spacing.section }}>
        <Pane tone="scene" testID="route-hero" style={{ gap: spacing.tight, minHeight: heroBox }}>
          <Eyebrow>Practice centre</Eyebrow>
          <AppText variant="title" headingLevel={2}>
            Choose an exercise
          </AppText>
          {/* One line, not four. The paragraph explained the scope of practice and
              the sentence under it repeated the same promise, which pushed the
              first exercise below the fold on a phone. The promise itself stays
              on the session screen, where a learner is about to answer; this line
              says where the words come from. */}
          <AppText variant="bodySm" tone="muted">
            Every exercise comes from the words already on this device.
          </AppText>
          <AppText variant="caption" tone="tertiary">
            {count(state.practice.length)} sessions done ·{' '}
            {view.practiceAccuracy > 0
              ? `${percent(view.practiceAccuracy)} answers correct`
              : 'no answers yet'}
          </AppText>
        </Pane>

        <View style={{ gap: spacing.tight }}>
          <SectionTitle meta="Every mode uses these">Which words</SectionTitle>
          <View style={{ flexDirection: 'row', gap: spacing.chip, flexWrap: 'wrap' }}>
            <Chip
              label="All"
              accessibilityLabel="All levels"
              active={activeScope === 'ALL'}
              onPress={() => setScope('ALL')}
            />
            {LEVELS.map((level) => (
              <Chip
                key={level.code}
                label={level.code}
                compact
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
            {MODES.map((mode) => (
              <ModeCard
                key={mode}
                mode={mode}
                wide={wide}
                needsSpeech={mode === 'listening' && !ttsEnabled}
                onPress={() => begin(mode)}
              />
            ))}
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

      </View>
    </V4Screen>
  );
}

/**
 * One practice mode: a glyph, a title and one line of instruction.
 *
 * The card answers a tap through the shared press layer, so it settles like
 * every other control; it used to drop straight to 80% opacity. Its box is the
 * same at every label length — the blurb wraps inside a fixed minimum height
 * instead of making one card taller than its neighbour.
 */
function ModeCard({
  mode,
  wide,
  needsSpeech,
  onPress,
}: {
  mode: PracticeMode;
  wide: boolean;
  needsSpeech: boolean;
  onPress: () => void;
}) {
  const meta = PRACTICE_LABELS[mode];
  const press = usePressFeedback({ scale: 0.99 });
  return (
    <Animated.View
      style={[
        press.style,
        {
          flexGrow: 1,
          flexBasis: 250,
          flexShrink: 0,
          maxWidth: wide ? '48%' : '100%',
          minWidth: 0,
        },
      ]}
    >
      <HapticPressable
        intent="none"
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        aria-disabled={needsSpeech || undefined}
        /* The title, the blurb and the warning are its name. */
        style={({ pressed }) => ({ minHeight: 44, opacity: pressed ? 0.9 : 1 })}
      >
        <Pane style={{ gap: 6, minHeight: 116 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon
              name={MODE_ICONS[mode]}
              size={iconSize.lg}
              color={mode === 'difficult' ? colors.warning : colors.primary}
            />
            <AppText variant="bodyLg" weight="semibold" style={{ flex: 1, minWidth: 0 }}>
              {meta.title}
            </AppText>
            {needsSpeech ? <Tag tone="warning">Needs Speech</Tag> : null}
          </View>
          {/* The blurb is the description; the old caption under it opened the
              instruction list with the same sentence. */}
          <AppText variant="bodySm" tone="muted">
            {meta.blurb}
          </AppText>
        </Pane>
      </HapticPressable>
    </Animated.View>
  );
}
