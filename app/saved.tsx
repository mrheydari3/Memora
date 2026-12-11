import { useEffect } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { pushOnce } from '../services/navigation';
import { findEntry } from '../services/content/vocabulary';
import { count } from '../services/engines/format';
import { masteryOf } from '../services/memory-engin/projections';
import { AppText, Button, EmptyPanel, V4Screen, WordRow } from '../components/v4';
import { spacing } from '../theme/tokens';
import { useRouteSkeletonTest } from '../hooks/useRouteSkeletonTest';
import { SavedSkeleton } from '../components/RouteSkeletons';

export default function SavedScreen() {
  const router = useRouter();
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const words = state.bookmarks
    .map((id) => findEntry(id))
    .filter((word): word is NonNullable<typeof word> => Boolean(word));

  const skeletonForced = useRouteSkeletonTest();

  if (!loaded || skeletonForced) {
    return <SavedSkeleton />;
  }

  return (
    <V4Screen title="Saved words" back maxWidth={760}>
      <View style={{ paddingTop: 8, gap: spacing.row }}>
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
                  master={masteryOf(state, word.id).mastered}
                  saved
                  /* Everything here is saved; a state badge on every row was
                     noise over the one fact this list is about. */
                  showStatus={false}
                  onPress={() => pushOnce(router, `/word/${word.id}`)}
                />
              ))}
            </View>
            <Button
              label="Practise saved words"
              onPress={() => pushOnce(router, '/practice')}
            />
          </>
        )}
      </View>
    </V4Screen>
  );
}
