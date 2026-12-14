import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { pushOnce } from '../services/navigation';
import { SessionConflict, type SessionConflictAction } from '../components/SessionConflict';
import { findEntry } from '../services/content/vocabulary';
import { weakWords } from '../services/memory/policy/ranking';
import { overview } from '../services/engines/stats';
// One statistics module (WP-10): a row reads `wordView`, never the rule itself.
import { wordView } from '../services/view/overview';
import {
  AppText,
  Button,
  EmptyPanel,
  SectionTitle,
  Tag,
  V4Screen,
  WordRow,
} from '../components/v4';

export default function DifficultScreen() {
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

  const view = useMemo(() => overview(state), [state]);
  const words = weakWords(state, 60, { now: new Date() })
    .map((id) => findEntry(id))
    .filter((word): word is NonNullable<typeof word> => Boolean(word));

  const launch = () => {
    if (startPractice('difficult', state.prefs.level)) pushOnce(router, '/session');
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

  return (
    <V4Screen title="Difficult words" back maxWidth={760}>
      <View style={{ paddingTop: 8, gap: 16 }}>
        {conflict && state.session ? (
          <SessionConflict session={state.session} onAction={resolveConflict} startLabel="Start Difficult Words" />
        ) : null}
        {words.length === 0 ? (
          <EmptyPanel
            icon="lightning"
            title="No difficult words yet"
            body="Words you forget or miss are collected here, with the reason, so you can practise them."
            action={{ label: 'Open Practice', onPress: () => pushOnce(router, '/practice') }}
          />
        ) : (
          <>
            <SectionTitle meta={`${words.length} words`}>Needs attention</SectionTitle>
            <AppText variant="bodySm" tone="muted">
              Chosen from words you forgot, answers you missed and practice mistakes. Practice
              here never changes when a word comes back.
            </AppText>
            <Button
              label={`Practise ${Math.min(12, words.length)} difficult words`}
              onPress={begin}
            />
            <View style={{ gap: 2 }}>
              {words.map((word) => {
                const entry = view.weakness.find((weak) => weak.word.id === word.id);
                return (
                  <View key={word.id} style={{ gap: 2 }}>
                    <WordRow
                      word={word}
                      memory={state.memory[word.id]}
                      master={wordView(state, word.id).mastered}
                      onPress={() => pushOnce(router, `/word/${word.id}`)}
                    />
                    {entry?.reasons.length ? (
                      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                        {entry.reasons.map((reason) => (
                          <Tag key={reason} tone="warning">
                            {reason}
                          </Tag>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </>
        )}
      </View>
    </V4Screen>
  );
}
