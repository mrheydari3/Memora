import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { pushOnce } from '../services/navigation';
import { getWord } from '../services/engines/curriculum';
import { weakWordIds } from '../services/engines/session';
import { overview } from '../services/engines/stats';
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

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const view = useMemo(() => overview(state), [state]);
  const words = weakWordIds(state, 60)
    .map((id) => getWord(id))
    .filter((word): word is NonNullable<typeof word> => Boolean(word));

  const begin = () => {
    if (startPractice('difficult', state.prefs.level)) pushOnce(router, '/session');
  };

  return (
    <V4Screen title="Difficult words" back maxWidth={760}>
      <View style={{ paddingTop: 8, gap: 16 }}>
        {words.length === 0 ? (
          <EmptyPanel
            title="No difficult words yet"
            body="Words you lapse or miss in recall are collected here with the reason, so practice can target them."
            action={{ label: 'Open Practice', onPress: () => pushOnce(router, '/practice') }}
          />
        ) : (
          <>
            <SectionTitle meta={`${words.length} words`}>Needs attention</SectionTitle>
            <AppText variant="bodySm" tone="muted">
              Chosen from lapses, wrong recall answers and recorded practice mistakes. Practice
              here never changes the review schedule.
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
