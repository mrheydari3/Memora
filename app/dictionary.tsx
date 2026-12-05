import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { pushOnce } from '../services/navigation';
import { PageHeader, Surface } from '../components/v3';
import { AppText, Screen, SearchBar } from '../components';
import { ALL_WORDS } from '../services/engines/curriculum';
import { normalizeEn, normalizeFa } from '../services/engines/persian';
import { colors, iconSize } from '../theme/tokens';
import { MaterialIcons } from '../components/Icon';

const MAX_RESULTS = 80;

/** Dictionary — offline search over the bundled curriculum, both scripts. */
export default function DictionaryScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const normalized = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (normalized.length === 0) return ALL_WORDS.slice(0, MAX_RESULTS);
    const en = normalizeEn(normalized);
    const fa = normalizeFa(normalized);
    return ALL_WORDS.filter((word) => {
      const english = normalizeEn(word.en);
      const persian = normalizeFa(word.fa);
      return english.includes(en) || persian.includes(fa);
    }).slice(0, MAX_RESULTS);
  }, [normalized]);

  return (
    <Screen scroll gutter header={<PageHeader title="Dictionary" back />}>
      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Search English or Persian"
        accessibilityLabel="Search the dictionary"
      />

      <AppText variant="caption" tone="muted" style={{ marginTop: 10 }}>
        {query.trim()
          ? `${results.length} result${results.length === 1 ? '' : 's'}`
          : `6,080 words · showing the first ${results.length}`}
      </AppText>

      <View style={{ gap: 8, marginTop: 12 }}>
        {results.map((word) => (
          <Pressable
            key={word.id}
            accessibilityRole="button"
            accessibilityLabel={`${word.en}, ${word.fa}`}
            onPress={() => pushOnce(router, `/word/${word.id}`)}
          >
            <Surface tone="pane" radius="card" padding="md">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="body" weight="semibold" numberOfLines={1}>
                    {word.en}
                  </AppText>
                  <AppText variant="bodySm" tone="muted" numberOfLines={1} style={{ marginTop: 2 }}>
                    {word.fa}
                  </AppText>
                </View>
                <AppText variant="caption" tone="tertiary">
                  {word.level}
                </AppText>
                <MaterialIcons
                  name="chevron-right"
                  size={iconSize.sm}
                  color={colors.outline}
                />
              </View>
            </Surface>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
