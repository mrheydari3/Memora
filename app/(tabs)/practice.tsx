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
} from '../../components/v4';
import { typography } from '../../theme/tokens';
import { Chip } from '../../components/Chip';
import { HapticPressable } from '../../components/haptics/HapticPressable';
import { usePressFeedback } from '../../motion';
import { useRouteSkeletonTest } from '../../hooks/useRouteSkeletonTest';
import { useTabBarHeight } from '../../hooks/useTabBarHeight';
import { useViewportInsets } from '../../hooks/useViewportInsets';
import { dockClearance } from '../../services/viewport';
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

/** Two caption lines: the height every row reserves for its instruction. */
const CAPTION_TWO_LINES = typography.caption.lineHeight * 2;
/** The shortest a row may be with one reserved title line and two caption lines. */
const ROW_MIN_HEIGHT = 56;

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
 * Practice — nine modes, one scope, one screen.
 *
 * The modes are nine full-width rows, one under the other (5.0.10 restored this
 * from 4.4; Hadi asked for the layout he had before the 5.0 tile grid). Each row
 * is one tap target: its icon on the left, its title, and its own instruction
 * under the title. The page title carries the count, the scope chips sit under
 * it, and Recent sessions closes the page.
 *
 * Listening plays its prompt through speech synthesis. With Text-to-Speech off
 * it cannot be performed, so its row says so and one press opens Speech
 * settings: not a dead tap, and not a warning that hides the other eight modes.
 */
export default function PracticeScreen() {
  const router = useRouter();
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
    // exercise cannot be performed at all, so its row says why and goes to the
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
  const scopeBox = useRouteHeroBox('practice');

  // The page's own tail: the dock as it is drawn, plus the home indicator, plus
  // one gutter step. The shell's figure reads the dock token; on a phone the bar
  // sits above the indicator, so the token alone left the last row under it.
  const viewport = useViewportInsets();
  const barHeight = useTabBarHeight();
  const tail = useMemo(
    () => dockClearance(barHeight, viewport.bottom, spacing.screen),
    [barHeight, viewport.bottom]
  );

  if (!loaded || skeletonForced) {
    return <PracticeSkeleton />;
  }

  return (
    <V4Screen
      title="Practice"
      tabClearance
      actions={<Tag>{count(weakTotal)} to work on</Tag>}
    >
      <View style={{ paddingTop: 8, gap: spacing.tight, paddingBottom: tail }}>
        {/* The scope row is the page's first box, so the skeleton reserves it. */}
        <View testID="route-hero" style={{ minHeight: scopeBox, justifyContent: 'center' }}>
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
          {MODES.map((mode) => (
            <ModeRow
              key={mode}
              mode={mode}
              needsSpeech={mode === 'listening' && !ttsEnabled}
              onPress={() => begin(mode)}
            />
          ))}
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
 * One practice mode, one row, one tap target.
 *
 * Icon on the left, the title with its one-line instruction under it, and a
 * chevron only where the row opens something else (Listening without speech opens
 * Speech settings). Every other row starts the mode in place, so it carries no
 * chevron and no second control: the whole row is the button.
 */
function ModeRow({
  mode,
  needsSpeech,
  onPress,
}: {
  mode: PracticeMode;
  needsSpeech: boolean;
  onPress: () => void;
}) {
  const meta = PRACTICE_LABELS[mode];
  const press = usePressFeedback({ scale: 0.99 });
  const isWeak = mode === 'difficult';
  return (
    <Animated.View style={[press.style, { width: '100%' }]}>
      <HapticPressable
        intent="none"
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        /* The title starts the name; the state that changes the destination
           follows it, in words. */
        accessibilityHint={needsSpeech ? 'Opens Speech settings' : undefined}
        style={({ pressed }) => ({ width: '100%', minHeight: 56, opacity: pressed ? 0.9 : 1 })}
      >
        <Pane
          style={{
            minHeight: ROW_MIN_HEIGHT,
            paddingVertical: 10,
            paddingHorizontal: 12,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          }}
        >
          {/* A fixed box, centred on the row: a two-line instruction makes the
              row taller, and the icon follows the row, not the first line. */}
          <View
            style={{
              width: iconSize.md,
              height: iconSize.md,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon
              name={MODE_ICONS[mode]}
              size={iconSize.md}
              color={isWeak ? colors.warning : colors.primary}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2, justifyContent: 'center' }}>
            <AppText variant="bodySm" weight="semibold">
              {meta.title}
            </AppText>
            {/* Two lines are reserved on every row, so nine descriptions of
                different lengths still make nine rows of one height. A longer
                one is clamped at a line boundary, never cut mid-line. */}
            <AppText
              variant="caption"
              tone={needsSpeech ? 'warning' : 'tertiary'}
              numberOfLines={2}
              style={{ minHeight: CAPTION_TWO_LINES }}
            >
              {needsSpeech ? 'Text-to-Speech is off · opens Speech settings' : meta.blurb}
            </AppText>
          </View>
          {needsSpeech ? (
            <Icon name="caret-right" size={iconSize.sm} color={colors.outline} />
          ) : null}
        </Pane>
      </HapticPressable>
    </Animated.View>
  );
}
