import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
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
  SkeletonBlock,
  SkeletonGroup,
  V4Screen,
  WordRow,
  spacing,
} from '../components/v4';
import { SearchBar } from '../components/SearchBar';
import { Chip } from '../components/Chip';
import { useResponsive } from '../hooks/useResponsive';

type Filter = 'all' | 'learning' | 'mastered' | 'saved';

/**
 * One filter group, two shapes.
 *
 * Wide, the chips wrap: every filter is visible at once and the row costs one
 * or two lines. On a phone that wrap became four stacked rows at 320 and pushed
 * the results below the fold, so a phone gets one sideways rail per group — two
 * rows in total, never more — with the same 44px chips and their pressed state.
 * Nothing is hidden by this: a rail still scrolls every chip into reach.
 */
function ChipRow({ children, label }: { children: React.ReactNode; label: string }) {
  const { mobile } = useResponsive();
  if (!mobile) {
    return (
      <View style={{ flexDirection: 'row', gap: spacing.chip, flexWrap: 'wrap' }}>{children}</View>
    );
  }
  return (
    <ScrollView
      horizontal
      // `focusable`: a sideways region that scrolls must be reachable from the
      // keyboard, the same rule the page body follows (axe: scrollable-region).
      focusable
      accessibilityLabel={label}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        flexDirection: 'row',
        gap: spacing.chip,
        paddingRight: spacing.chip,
        alignItems: 'center',
      }}
    >
      {children}
    </ScrollView>
  );
}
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
      <View style={{ paddingTop: 8, gap: spacing.tight }}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search English or Persian"
          accessibilityLabel="Search the dictionary"
        />
        {/* One pill, shared with every other filter row in the app, instead of
            this screen's private copy of one. */}
        <ChipRow label="Filter words by state">
          {FILTERS.map((entry) => (
            <Chip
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
        </ChipRow>
        <ChipRow label="Filter words by level">
          <Chip
            label="All"
            accessibilityLabel="All levels"
            active={level === 'ALL'}
            onPress={() => setLevel('ALL')}
          />
          {(['A1', 'A2', 'B1', 'B2', 'C1'] as LevelCode[]).map((code) => (
            <Chip
              key={code}
              label={code}
              compact
              active={level === code}
              onPress={() => setLevel(code)}
            />
          ))}
        </ChipRow>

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
                /* The list is not the place to stamp a state on every word:
                   the filters above already say what this list holds. */
                showStatus={false}
                onPress={() => pushOnce(router, `/word/${word.id}`)}
              />
            ))}
          </View>
        )}
      </View>
    </V4Screen>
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
