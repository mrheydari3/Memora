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
import { weakWords } from '../../services/memory/policy/ranking';
import type { LevelCode, PracticeMode } from '../../services/engines/types';
import {
  AppText,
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

/** The mode the phone shows first, as a full-width card. */
const RECOMMENDED: PracticeMode = 'quick';

/**
 * Practice — nine modes, one scope, one screen.
 *
 * Nine 116 px cards plus the hero made choosing a mode a scroll rather than a
 * choice: the fifth mode and its state sat below the fold (B5). The nine modes
 * are now a 2 × 5 grid — the recommended one full width, the other eight as
 * compact tiles — so every mode, and every mode's state, is on the screen
 * without a scroll at 390 × 844. Titles, modes and behaviour are unchanged.
 *
 * Listening plays its prompt through speech synthesis. With Text-to-Speech off
 * it cannot be performed, so its own tile says so and one press opens Speech
 * settings: not a dead tap, and not a warning that hides the other eight modes.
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
  const weakTotal = useMemo(() => weakWords(state, 60, { now }).length, [state, now]);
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
    // exercise cannot be performed at all, so its tile says why and goes to the
    // switch that fixes it (STAB-022, 5.0 Phase 4).
    if (mode === 'listening' && !ttsEnabled) {
      pushOnce(router, '/settings/tts' as never);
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

  const others = MODES.filter((mode) => mode !== RECOMMENDED);

  return (
    <V4Screen title="Practice" tabClearance actions={<Tag>{count(weakTotal)} to work on</Tag>}>
      <View style={{ paddingTop: 8, gap: spacing.tight }}>
        <Pane tone="scene" testID="route-hero" style={{ gap: 6, minHeight: heroBox }}>
          <AppText variant="title" headingLevel={2}>
            Choose an exercise
          </AppText>
          <AppText variant="bodySm" tone="muted">
            Words on this device. Practice never changes the schedule.
          </AppText>
        </Pane>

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

        {conflict && state.session ? (
          <SessionConflict
            session={state.session}
            onAction={resolveConflict}
            startLabel={`Start ${PRACTICE_LABELS[conflict].title}`}
          />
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

        <View style={{ gap: 8 }}>
          <ModeTile
            mode={RECOMMENDED}
            wide
            needsSpeech={false}
            onPress={() => begin(RECOMMENDED)}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {others.map((mode) => (
              <ModeTile
                key={mode}
                mode={mode}
                wide={false}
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
 * One practice mode: a glyph, a title, and the mode's own state.
 *
 * The recommended mode is a full-width card and keeps its one-line
 * instruction. The other eight are compact tiles whose title is the whole
 * label; the instruction arrives in the session, where it is needed. A tile
 * that cannot run says so inside itself rather than in a banner above the grid.
 */
function ModeTile({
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
  const unavailable = needsSpeech;
  return (
    <Animated.View
      style={[
        press.style,
        wide
          ? { width: '100%' }
          : {
              flexGrow: 1,
              flexBasis: '46%',
              flexShrink: 0,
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
        /* The title starts the name; the state that changes the destination
           follows it, in words. */
        accessibilityHint={unavailable ? 'Opens Speech settings' : undefined}
        style={({ pressed }) => ({ minHeight: 44, opacity: pressed ? 0.9 : 1 })}
      >
        <Pane
          style={{
            gap: 4,
            minHeight: wide ? 64 : 60,
            paddingVertical: 10,
            justifyContent: 'center',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon
              name={MODE_ICONS[mode]}
              size={iconSize.md}
              color={mode === 'difficult' ? colors.warning : colors.primary}
            />
            <AppText
              variant="bodySm"
              weight="semibold"
              style={{ flex: 1, minWidth: 0 }}
            >
              {meta.title}
            </AppText>
            {wide ? <Icon name="caret-right" size={iconSize.sm} color={colors.outline} /> : null}
          </View>
          {wide ? (
            <AppText variant="caption" tone="tertiary">
              {meta.blurb}
            </AppText>
          ) : null}
          {unavailable ? (
            // The state belongs to the tile it blocks: the learner reads why
            // before the tap, and the tap is the fix, not a refusal.
            <AppText variant="caption" tone="warning">
              Text-to-Speech is off · opens Speech settings
            </AppText>
          ) : null}
        </Pane>
      </HapticPressable>
    </Animated.View>
  );
}

