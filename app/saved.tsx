import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { pushOnce } from '../services/navigation';
import { findEntry } from '../services/content/vocabulary';
import { count } from '../services/engines/format';
// One statistics module (WP-10): a row reads `wordView`, never the rule itself.
import { wordView } from '../services/view/overview';
import { SessionConflict, type SessionConflictAction } from '../components/SessionConflict';
import { AppText, Button, EmptyPanel, V4Screen, WordRow } from '../components/v4';
import { spacing } from '../theme/tokens';
import { useRouteSkeletonTest } from '../hooks/useRouteSkeletonTest';
import { SavedSkeleton } from '../components/RouteSkeletons';

/**
 * Saved words — the shelf the learner chose to keep.
 *
 * The button read "Practise saved words" and opened the Practice hub, where no
 * saved scope existed: the promise of a run became a place to choose again
 * (B15). It now starts a practice run over the saved pool, and the session and
 * its result carry the name "Saved words", so the shelf stays the subject after
 * the last card.
 */
export default function SavedScreen() {
  const router = useRouter();
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const startPractice = useLearningStore((store) => store.startPractice);
  const discard = useLearningStore((store) => store.discard);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const words = state.bookmarks
    .map((id) => findEntry(id))
    .filter((word): word is NonNullable<typeof word> => Boolean(word));

  const launch = () => {
    if (startPractice('quick', 'SAVED')) pushOnce(router, '/session');
  };

  const begin = () => {
    if (state.session) setConflict(true);
    else launch();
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

  if (!loaded || skeletonForced) {
    return <SavedSkeleton />;
  }

  return (
    <V4Screen title="Saved words" back maxWidth={760}>
      <View style={{ paddingTop: 8, gap: spacing.row }}>
        {conflict && state.session ? (
          <SessionConflict
            session={state.session}
            onAction={resolveConflict}
            startLabel="Start Quick Recall"
          />
        ) : null}
        {words.length === 0 ? (
          <EmptyPanel
            icon="bookmark-simple"
            title="No saved words yet"
            body="Use the bookmark on a word or in a session. Saved words stay on this device and are available offline."
            action={{ label: 'Open dictionary', onPress: () => pushOnce(router, '/dictionary') }}
          />
        ) : (
          <>
            <AppText variant="bodySm" tone="muted" testID="route-hero">
              {count(words.length)} {words.length === 1 ? 'word' : 'words'} saved for later.
            </AppText>
            <View style={{ gap: 2 }}>
              {words.map((word) => (
                <WordRow
                  key={word.id}
                  word={word}
                  memory={state.memory[word.id]}
                  master={wordView(state, word.id).mastered}
                  saved
                  /* Everything here is saved; a state badge on every row was
                     noise over the one fact this list is about. */
                  showStatus={false}
                  onPress={() => pushOnce(router, `/word/${word.id}`)}
                />
              ))}
            </View>
            {/* The label names the run it starts, and the run is the saved
                shelf itself (B15). Four words are the smallest pool a choice
                exercise can be built from; below that the shelf stays a list. */}
            <Button
              label={
                words.length === 1 ? 'Practise this word' : `Practise these ${words.length} words`
              }
              onPress={begin}
              disabled={words.length < 4}
            />
            {words.length < 4 ? (
              <AppText variant="caption" tone="tertiary">
                {`A practice run needs four words. Save ${4 - words.length} more and the run opens.`}
              </AppText>
            ) : null}
          </>
        )}
      </View>
    </V4Screen>
  );
}
