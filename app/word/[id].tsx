import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { PageHeader, Surface } from '../../components/v3';
import { AppText, Screen } from '../../components';
import { getWord } from '../../services/engines/curriculum';

/** One word's entry; `/word/en-a1-0001` is a supported deep link. */
export default function WordScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const word = getWord(params.id ?? '');

  if (!word) {
    return (
      <Screen scroll gutter header={<PageHeader title="Word" back />}>
        <Surface tone="pane" radius="card" padding="md">
          <AppText variant="body" weight="semibold">
            That word is not in the curriculum
          </AppText>
          <AppText variant="bodySm" tone="muted" style={{ marginTop: 4 }}>
            Search the dictionary to find one that is.
          </AppText>
        </Surface>
      </Screen>
    );
  }

  return (
    <Screen scroll gutter header={<PageHeader title="Word" back />}>
      <Surface tone="scene" radius="card">
        <AppText variant="caption" tone="muted">
          {`${word.level} · ${word.id}`}
        </AppText>
        <AppText variant="display" weight="semibold" style={{ marginTop: 6 }}>
          {word.en}
        </AppText>
        <AppText variant="headline" tone="muted" style={{ marginTop: 10 }}>
          {word.fa}
        </AppText>
      </Surface>

      {word.example ? (
        <View style={{ marginTop: 18 }}>
          <AppText variant="caption" tone="muted">
            Example
          </AppText>
          <Surface tone="pane" radius="card" padding="md" style={{ marginTop: 8 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <AppText variant="body" style={{ flexShrink: 0 }}>
                {word.example}
              </AppText>
            </ScrollView>
          </Surface>
        </View>
      ) : null}
    </Screen>
  );
}
