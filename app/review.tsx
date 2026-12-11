import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { useToday } from '../hooks/useToday';
import { pushOnce } from '../services/navigation';
import { findEntry } from '../services/content/vocabulary';
import { reviewPlan } from '../services/engines/session';
import { overview } from '../services/engines/stats';
import { masteryOf } from '../services/memory-engin/projections';
import { count, percent } from '../services/engines/format';
import {
  AppText,
  Button,
  EmptyPanel,
  Eyebrow,
  Icon,
  Meter,
  Pane,
  SectionTitle,
  Tag,
  V4Screen,
  WordRow,
  colors,
  iconSize,
  spacing,
} from '../components/v4';
import { typePx } from '../theme/tokens';
import { SessionConflict, type SessionConflictAction } from '../components/SessionConflict';
import { HapticPressable } from '../components/haptics/HapticPressable';
import { useRouteSkeletonTest } from '../hooks/useRouteSkeletonTest';
import { useRouteHeroBox } from '../components/RouteSkeletons';
import { ReviewSkeleton } from '../components/RouteSkeletons';

/**
 * Words to review — the number, the action, then the queue.
 *
 * 4.4 made this a page instead of a destination. Today owns the daily action
 * (its hero prints the same count and starts the same review), so a Review tab
 * showed one number and one button twice. The page keeps everything the tab
 * had: the count, one action, the queue, one record line, and the overdue and
 * conflict warnings. "Scheduled by FSRS" became "Ready today", because a
 * learner does not need the scheduler's name to start a review.
 */
export default function ReviewScreen() {
  const router = useRouter();
  const nowValue = useToday();
  const now = useMemo(() => new Date(nowValue), [nowValue]);
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const startReview = useLearningStore((store) => store.startReview);
  const discard = useLearningStore((store) => store.discard);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state, now), [state, now]);
  const plan = useMemo(() => reviewPlan(state, now), [state, now]);
  const due = plan.due;
  const ready = plan.sessionSize;
  const overdue = plan.overdue;
  const preview = plan.ids
    .slice(0, 5)
    .map((id) => findEntry(id))
    .filter((word): word is NonNullable<typeof word> => Boolean(word));

  /**
   * Never a dead tap: the press either opens the review or says why not.
   *
   * A practice run left behind by an older build (or by another tab) used to
   * swallow it silently, because `startReview` refuses while any session is
   * "active". Practice never writes the schedule, so it is retired here instead
   * of blocking; a lesson or a review keeps its progress and asks first.
   */
  const launch = () => {
    if (startReview()) {
      setNotice(null);
      pushOnce(router, '/session');
      return;
    }
    setNotice('Nothing is ready right now, so there is no review to start.');
  };

  const begin = () => {
    const active = state.session;
    if (active && active.kind === 'practice') {
      discard();
      launch();
      return;
    }
    if (active) {
      setConflict(true);
      return;
    }
    launch();
  };

  const resolveConflict = (action: SessionConflictAction) => {
    setConflict(false);
    if (action === 'resume') pushOnce(router, '/session');
    else if (action === 'start') {
      discard();
      launch();
    } else if (action === 'discard') discard();
  };

  const skeletonForced = useRouteSkeletonTest();
  const heroBox = useRouteHeroBox('review');

  if (!loaded || skeletonForced) {
    return <ReviewSkeleton />;
  }

  return (
    <V4Screen
      title="Words to review"
      back
      actions={<Tag tone={overdue > 0 ? 'warning' : 'quiet'}>{overdue > 0 ? `${overdue} overdue` : 'On schedule'}</Tag>}
    >
      <View style={{ paddingTop: 8, gap: spacing.section }}>
        {conflict && state.session ? (
          <SessionConflict session={state.session} onAction={resolveConflict} startLabel="Start review" />
        ) : null}
        <Pane tone="scene" testID="route-hero" style={{ gap: spacing.tight, minHeight: heroBox }}>
          <Eyebrow>Ready today</Eyebrow>
          {ready > 0 ? (
            <>
              <View style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                  <AppText variant="display" headingLevel={2} style={typePx('metric')}>
                    {count(ready)}
                  </AppText>
                  <AppText variant="headline" tone="muted" style={{ paddingBottom: 7 }}>
                    {ready === 1 ? 'word ready' : 'words ready'}
                  </AppText>
                </View>
                <AppText variant="body" tone="muted">
                  {overdue > 0
                    ? `${overdue} overdue · ${plan.used} of ${plan.limit} reviews done today.`
                    : `${plan.used} of ${plan.limit} reviews done today · recall first, then rate.`}
                </AppText>
              </View>
              <Meter
                value={Math.min(1, plan.used / Math.max(1, plan.limit))}
                label="Reviews done today"
              />
              <Button
                label={`Review ${count(ready)} ${ready === 1 ? 'word' : 'words'}`}
                icon="play"
                onPress={begin}
              />
              {notice ? (
                <AppText variant="bodySm" tone="warning" accessibilityRole="alert">
                  {notice}
                </AppText>
              ) : null}
            </>
          ) : due > 0 ? (
            <EmptyPanel
              icon="calendar-check"
              title="Today's review limit is reached"
              body={`${plan.used} of ${plan.limit} reviews done today. ${count(due)} ${due === 1 ? 'word is' : 'words are'} still waiting and will be ready tomorrow.`}
              action={{ label: 'Practise instead', onPress: () => pushOnce(router, '/practice') }}
            />
          ) : (
            <EmptyPanel
              icon="check-circle"
              title="Nothing is ready right now"
              body="Words come back here when it is time to review them. Learning a new lesson adds words to this queue for tomorrow."
              action={{ label: 'Continue learning', onPress: () => pushOnce(router, '/learn') }}
            />
          )}
        </Pane>

        {preview.length > 0 ? (
          <View style={{ gap: 2 }}>
            <SectionTitle meta={due > ready ? `${due} waiting` : undefined}>Next in the queue</SectionTitle>
            {preview.map((word) => (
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

        <Pane style={{ gap: spacing.tight }}>
          <SectionTitle>Your record</SectionTitle>
          <AppText variant="bodySm" tone="muted">
            All time · {count(view.totalReviews)} reviews ·{' '}
            {view.totalReviews > 0 ? `${percent(view.reviewAccuracy)} recalled` : 'no recall yet'}
          </AppText>
          <HapticPressable
            intent="none"
            onPress={() => pushOnce(router, '/statistics')}
            accessibilityRole="button"
            style={({ pressed }) => ({
              minHeight: 44,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <AppText variant="bodySm" tone="accent" weight="semibold" style={{ flex: 1 }}>
              Statistics
            </AppText>
            <Icon name="caret-right" size={iconSize.md} color={colors.primary} />
          </HapticPressable>
        </Pane>
      </View>
    </V4Screen>
  );
}
