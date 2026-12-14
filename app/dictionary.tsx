import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLearningStore } from '../store/useLearningStore';
import { pushOnce } from '../services/navigation';
import { ALL_ENTRIES } from '../services/content/vocabulary';
import { count } from '../services/engines/format';
// One statistics module (WP-10): the mastered set comes from `overview`.
import { overview } from '../services/view/overview';
import { searchCurriculum } from '../services/engines/persian';
import type { LevelCode, VocabWord } from '../services/engines/types';
import {
  AppText,
  Button,
  EmptyPanel,
  SkeletonBlock,
  SkeletonGroup,
  V4Screen,
  WordRow,
  spacing,
} from '../components/v4';
import { GlossRun } from '../components/GlossRun';
import { Toast } from '../components/Toast';
import { NoticeLine } from '../components/NoticeLine';
import { SearchBar } from '../components/SearchBar';
import { Chip } from '../components/Chip';
import { useResponsive } from '../hooks/useResponsive';

type Filter = 'all' | 'learning' | 'mastered' | 'saved';

/**
 * One filter group.
 *
 * Wide, the chips wrap at the shared gap: every filter is visible at once. On a
 * phone that wrap cost four stacked rows at 320 and pushed the results below the
 * fold. The chips there are dense — 6px of side padding and the 44px press box —
 * and their gaps tighten to 2px, which holds each group to one line at 320 while
 * every filter stays in place, in view, with its 44px target and pressed state.
 * The row still wraps, so 200 % text and narrow phones fold it instead of
 * pushing a chip off the screen.
 */
function ChipRow({ children }: { children: React.ReactNode }) {
  const { mobile } = useResponsive();
  return (
    <View style={{ flexDirection: 'row', gap: mobile ? 2 : spacing.chip, flexWrap: 'wrap' }}>
      {children}
    </View>
  );
}

/** One page of rows. The list pages; the total is the whole filtered set. */
const PAGE_SIZE = 50;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'learning', label: 'Learning' },
  { key: 'mastered', label: 'Mastered' },
  { key: 'saved', label: 'Saved' },
];
const LEVEL_CODES: LevelCode[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

const isFilter = (value: string | undefined): value is Filter =>
  FILTERS.some((entry) => entry.key === value);
const isLevel = (value: string | undefined): value is LevelCode | 'ALL' =>
  value === 'ALL' || LEVEL_CODES.some((code) => code === value);

/**
 * The query, as its own run.
 *
 * A Persian query is a Persian run (`GlossRun`: `lang="fa"`, `dir="rtl"`,
 * isolated), never a substring of an English sentence: bidi would decide where
 * the quotes and the count land (5.0, B16).
 */
function QueryRun({ value }: { value: string }) {
  if (/[\u0600-\u06FF]/.test(value)) return <GlossRun>{value}</GlossRun>;
  return (
    <AppText variant="bodySm" weight="semibold">
      {`“${value}”`}
    </AppText>
  );
}

/**
 * Dictionary — offline search over the bundled curriculum, both scripts.
 *
 * 5.0 (B13, B14): search reports a true total and pages in 50s; the filters run
 * over every match, not over the first page; the query and the filters live in
 * the URL, so a refresh and a Back from a word return to the same list and an
 * unknown value falls back to All; and each row saves its word without opening
 * it, with a receipt that can be undone.
 */
export default function DictionaryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; filter?: string; level?: string }>();
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const toggleBookmark = useLearningStore((store) => store.toggleBookmark);

  // The URL is the state's first source. An unknown filter or level is All, so
  // a hand-edited or stale link never lands on an empty screen.
  const [query, setQuery] = useState(() => (typeof params.q === 'string' ? params.q : ''));
  const [filter, setFilter] = useState<Filter>(() =>
    isFilter(params.filter) ? params.filter : 'all'
  );
  const [level, setLevel] = useState<LevelCode | 'ALL'>(() =>
    isLevel(params.level) ? params.level : 'ALL'
  );
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [toast, setToast] = useState<{ message: string; undo: () => void } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Dense chips are a phone shape; the wide screen keeps the shared pill.
  const { mobile } = useResponsive();

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  // The address bar follows the list. Refresh reads it back, and Back from a
  // word returns to the same query and filters.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const search = new URLSearchParams();
    if (query.trim()) search.set('q', query);
    if (filter !== 'all') search.set('filter', filter);
    if (level !== 'ALL') search.set('level', level);
    const next = `/dictionary${search.toString() ? `?${search.toString()}` : ''}`;
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== next) window.history.replaceState(window.history.state, '', next);
  }, [query, filter, level]);

  // A new question starts at its first page.
  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [query, filter, level]);

  const masteredIds = useMemo(() => overview(state).masteredIds, [state]);

  const matches = useMemo(() => {
    // Every word is searched and every match is filtered; the old code took the
    // first 500 hits and then filtered them, so a level filter could hide
    // matches that existed (B13).
    const base = query.trim()
      ? searchCurriculum(ALL_ENTRIES, query, ALL_ENTRIES.length).map((hit) => hit.word)
      : ALL_ENTRIES;
    return base.filter((word: VocabWord) => {
      if (level !== 'ALL' && word.level !== level) return false;
      const memory = state.memory[word.id];
      if (filter === 'learning') {
        return Boolean(memory?.introducedAt) && !masteredIds.has(word.id);
      }
      if (filter === 'mastered') return masteredIds.has(word.id);
      if (filter === 'saved') return state.bookmarks.includes(word.id);
      return true;
    });
  }, [query, filter, level, state.memory, state.bookmarks, state.ledger, masteredIds]);

  const total = matches.length;
  const rows = matches.slice(0, visible);
  const remaining = Math.max(0, total - rows.length);
  const filtering = filter !== 'all' || level !== 'ALL';

  const clearFilters = () => {
    setFilter('all');
    setLevel('ALL');
  };

  const save = async (word: VocabWord) => {
    setSaveError(null);
    const result = await toggleBookmark(word.id);
    if (!result.ok) {
      setToast(null);
      setSaveError(result.message);
      return;
    }
    setToast({
      message: result.saved ? `Saved ${word.en}` : `Removed ${word.en}`,
      undo: () => {
        setToast(null);
        void toggleBookmark(word.id);
      },
    });
  };

  if (!loaded) {
    return (
      <V4Screen title="Dictionary" back maxWidth={760}>
        <DictionarySkeleton />
      </V4Screen>
    );
  }

  return (
    <V4Screen
      title="Dictionary"
      back
      maxWidth={760}
      overlay={
        toast ? (
          <Toast
            key={toast.message}
            testID="dictionary-toast"
            message={toast.message}
            action={{ label: 'Undo', onPress: toast.undo }}
            onDismiss={() => setToast(null)}
          />
        ) : null
      }
    >
      <View style={{ paddingTop: 8, gap: spacing.tight }}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search English or Persian"
          accessibilityLabel="Search the dictionary"
        />
        {/* One pill, shared with every other filter row in the app, instead of
            this screen's private copy of one. */}
        <ChipRow>
          {FILTERS.map((entry) => (
            <Chip
              key={entry.key}
              label={
                entry.key === 'saved'
                  ? `${entry.label} (${state.bookmarks.length})`
                  : entry.label
              }
              dense={mobile}
              active={filter === entry.key}
              onPress={() => setFilter(entry.key)}
            />
          ))}
        </ChipRow>
        <ChipRow>
          <Chip
            label="All"
            accessibilityLabel="All levels"
            dense={mobile}
            active={level === 'ALL'}
            onPress={() => setLevel('ALL')}
          />
          {LEVEL_CODES.map((code) => (
            <Chip
              key={code}
              label={code}
              compact
              dense={mobile}
              active={level === code}
              onPress={() => setLevel(code)}
            />
          ))}
        </ChipRow>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          {query.trim() ? (
            <View
              style={{ flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
            >
              <AppText variant="caption" tone="tertiary" testID="dictionary-total">
                {`${count(total)} ${total === 1 ? 'result' : 'results'} for`}
              </AppText>
              <QueryRun value={query.trim()} />
            </View>
          ) : (
            <AppText variant="caption" tone="tertiary" testID="dictionary-total">
              {filter === 'all' && level === 'ALL'
                ? `${count(ALL_ENTRIES.length)} words · offline`
                : `${count(total)} words · ${filter === 'all' ? level : filter}`}
            </AppText>
          )}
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

        {saveError ? (
          <NoticeLine tone="danger" icon="warning-circle" testID="dictionary-save-error">
            {saveError}
          </NoticeLine>
        ) : null}

        {total === 0 ? (
          <EmptyPanel
            icon={filter === 'saved' ? 'bookmark-simple' : 'magnifying-glass'}
            title={filter === 'saved' ? 'No saved words yet' : 'No words match'}
            body={
              filter === 'saved'
                ? 'Bookmark a word from the dictionary or a session and it appears here.'
                : query.trim()
                  ? filtering
                    ? 'No word matches this query with the filters you set. Clear them, or try a shorter word.'
                    : 'Try a shorter English prefix, a Persian meaning, or a different spelling.'
                  : filtering
                    ? 'The filter you set has no words here. Clear it to see the list.'
                    : 'Try a shorter English prefix or a Persian meaning.'
            }
            action={filtering ? { label: 'Clear filters', onPress: clearFilters } : undefined}
          />
        ) : (
          <View style={{ gap: 2 }}>
            {rows.map((word) => (
              <WordRow
                key={word.id}
                word={word}
                memory={state.memory[word.id]}
                master={masteredIds.has(word.id)}
                saved={state.bookmarks.includes(word.id)}
                /* The list is not the place to stamp a state on every word:
                   the filters above already say what this list holds. */
                showStatus={false}
                onPress={() => pushOnce(router, `/word/${word.id}`)}
                onSave={() => void save(word)}
              />
            ))}
            {remaining > 0 ? (
              <View style={{ paddingTop: 10 }}>
                <Button
                  label={`Show ${Math.min(PAGE_SIZE, remaining)} more`}
                  variant="secondary"
                  size="md"
                  onPress={() => setVisible((value) => value + PAGE_SIZE)}
                />
                <AppText variant="caption" tone="tertiary" style={{ paddingTop: 6 }}>
                  {`${count(rows.length)} of ${count(total)} shown`}
                </AppText>
              </View>
            ) : null}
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
