import { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { pushOnce } from '../services/navigation';
import { ALL_ENTRIES } from '../services/content/vocabulary';
import { count } from '../services/engines/format';
import { isMastered } from '../services/engines/memory';
import { masteryOf } from '../services/memory-engin/projections';
import { searchCurriculum } from '../services/engines/persian';
import type { LevelCode } from '../services/engines/types';
import {
  AppText,
  EmptyPanel,
  Eyebrow,
  SkeletonBlock,
  SkeletonGroup,
  V4Screen,
  WordRow,
  colors,
  fills,
  radii,
} from '../components/v4';
import { SearchBar } from '../components/SearchBar';
import { usePressFeedback } from '../motion';

type Filter = 'all' | 'learning' | 'mastered' | 'saved';
const MAX_RESULTS = 60;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'learning', label: 'Learning' },
  { key: 'mastered', label: 'Mastered' },
  { key: 'saved', label: 'Saved' },
];

/** Dictionary — offline search over the bundled curriculum, both scripts. */
export default function DictionaryScreen() {
  const router = useRouter();
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const toggleBookmark = useLearningStore((store) => store.toggleBookmark);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [level, setLevel] = useState<LevelCode | 'ALL'>('ALL');

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const results = useMemo(() => {
    const base = query.trim()
      ? searchCurriculum(ALL_ENTRIES, query, 500).map((hit) => hit.word)
      : ALL_ENTRIES;
    return base
      .filter((word) => {
        if (level !== 'ALL' && word.level !== level) return false;
        const memory = state.memory[word.id];
        if (filter === 'learning') return Boolean(memory?.introducedAt) && !masteryOf(state, word.id).mastered;
        if (filter === 'mastered') return masteryOf(state, word.id).mastered;
        if (filter === 'saved') return state.bookmarks.includes(word.id);
        return true;
      })
      .slice(0, MAX_RESULTS);
  }, [query, filter, level, state.memory, state.bookmarks, state.ledger]);

  if (!loaded) {
    return (
      <V4Screen title="Dictionary" back maxWidth={760}>
        <DictionarySkeleton />
      </V4Screen>
    );
  }

  return (
    <V4Screen title="Dictionary" back maxWidth={760}>
      <View style={{ paddingTop: 8, gap: 12 }}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search English or Persian"
          accessibilityLabel="Search the dictionary"
        />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {FILTERS.map((entry) => (
            <FilterChip
              key={entry.key}
              label={
                entry.key === 'saved'
                  ? `${entry.label} (${state.bookmarks.length})`
                  : entry.label
              }
              active={filter === entry.key}
              onPress={() => setFilter(entry.key)}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <FilterChip label="All levels" active={level === 'ALL'} onPress={() => setLevel('ALL')} />
          {(['A1', 'A2', 'B1', 'B2', 'C1'] as LevelCode[]).map((code) => (
            <FilterChip key={code} label={code} active={level === code} onPress={() => setLevel(code)} />
          ))}
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          <AppText variant="caption" tone="tertiary">
            {query.trim()
              ? `${results.length}${results.length === MAX_RESULTS ? '+' : ''} result${results.length === 1 ? '' : 's'}`
              : `${count(ALL_ENTRIES.length)} words · ${filter === 'all' ? 'offline' : filter}`}
          </AppText>
          <Pressable
            onPress={() => pushOnce(router, '/saved' as never)}
            accessibilityRole="button"
            accessibilityLabel="Open saved words"
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <AppText variant="bodySm" tone="accent" weight="semibold">
              Saved words
            </AppText>
          </Pressable>
        </View>

        {results.length === 0 ? (
          <EmptyPanel
            icon={filter === 'saved' ? 'bookmark-simple' : 'magnifying-glass'}
            title={filter === 'saved' ? 'No saved words yet' : 'No words match'}
            body={
              filter === 'saved'
                ? 'Bookmark a word from the dictionary or a session and it appears here.'
                : 'Try a shorter English prefix, a Persian meaning, or another filter.'
            }
            action={
              filter !== 'all'
                ? { label: 'Clear filters', onPress: () => { setFilter('all'); setLevel('ALL'); } }
                : undefined
            }
          />
        ) : (
          <View style={{ gap: 2 }}>
            {results.map((word) => (
              <WordRow
                key={word.id}
                word={word}
                memory={state.memory[word.id]}
                master={masteryOf(state, word.id).mastered}
                saved={state.bookmarks.includes(word.id)}
                onPress={() => pushOnce(router, `/word/${word.id}`)}
                onToggleSaved={() => toggleBookmark(word.id)}
              />
            ))}
          </View>
        )}

        {results.length > 0 && query.trim() === '' && filter === 'all' && level === 'ALL' ? (
          <View style={{ alignItems: 'center', paddingVertical: 14, gap: 3 }}>
            <Eyebrow>Showing the first {MAX_RESULTS}</Eyebrow>
            <AppText variant="caption" tone="tertiary" align="center">
              Type to search all {count(ALL_ENTRIES.length)} words, or narrow by level and state.
            </AppText>
          </View>
        ) : null}
      </View>
    </V4Screen>
  );
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  // The same dip the shared Chip uses, so the dictionary's pills and the
  // library's filters answer a finger in one voice.
  const press = usePressFeedback({ scale: 0.94 });
  return (
    <Animated.View style={press.style}>
      <Pressable
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        aria-pressed={active}
        style={({ pressed }) => ({
          minHeight: 44,
          minWidth: 44,
          paddingHorizontal: 13,
          borderRadius: radii.pill,
          justifyContent: 'center',
          backgroundColor: active ? colors.primary : fills.tile,
          opacity: pressed ? 0.9 : 1,
        })}
      >
        <AppText variant="bodySm" weight="semibold" tone={active ? 'onAccent' : 'muted'}>
          {label}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

function DictionarySkeleton() {
  return (
    <View style={{ paddingTop: 8, gap: 12 }}>
      <SkeletonGroup label="Loading Dictionary" gap={12}>
        <SkeletonBlock height={44} radius={14} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[46, 90, 96, 94].map((width, chip) => (
            <SkeletonBlock key={chip} width={width} height={44} radius={999} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[82, 42, 42, 42, 42, 42].map((width, chip) => (
            <SkeletonBlock key={chip} width={width} height={44} radius={999} />
          ))}
        </View>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            minHeight: 44,
            gap: 10,
          }}
        >
          <SkeletonBlock width={126} height={14} radius={5} />
          <SkeletonBlock width={86} height={14} radius={5} />
        </View>
        <View style={{ gap: 2 }}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
            <View
              key={row}
              style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              <View style={{ flex: 1, gap: 5 }}>
                <SkeletonBlock width={row % 3 === 0 ? '38%' : '28%'} height={14} radius={6} />
                <SkeletonBlock width={row % 2 === 0 ? '22%' : '30%'} height={10} radius={4} />
              </View>
              <SkeletonBlock width={16} height={16} radius={8} />
              <SkeletonBlock width={54} height={26} radius={999} />
            </View>
          ))}
        </View>
      </SkeletonGroup>
    </View>
  );
}
