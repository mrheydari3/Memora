import { useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLearningStore } from '../../store/useLearningStore';
import { pushOnce } from '../../services/navigation';
import { findEntry } from '../../services/content/vocabulary';
import { count, percent } from '../../services/engines/format';
import { recordIsDue, recordStateName } from '../../services/memory/model/record';
import { countsOf } from '../../services/memory/model/legacyStore';
// One statistics module (WP-10): the page reads `wordView`, so it cannot say a
// different due date, mastery or chance-you-recall than any other screen.
import { wordView } from '../../services/view/overview';
import {
  AppText,
  AudioButton,
  Button,
  EmptyPanel,
  Eyebrow,
  LevelBadge,
  Pane,
  Row,
  SavedButton,
  SectionTitle,
  SkeletonBlock,
  SkeletonGroup,
  SkeletonText,
  StatStrip,
  Tag,
  V4Screen,
  colors,
  radii,
  spacing,
  useSectionGap,
} from '../../components/v4';
import { useResponsive } from '../../hooks/useResponsive';
import { Toast } from '../../components/Toast';
import { NoticeLine } from '../../components/NoticeLine';

export default function WordScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const sectionGap = useSectionGap(18);
  const { mobile } = useResponsive();
  const state = useLearningStore((store) => store.state);
  const loaded = useLearningStore((store) => store.loaded);
  const load = useLearningStore((store) => store.load);
  const toggleBookmark = useLearningStore((store) => store.toggleBookmark);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; undo: () => void } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const word = findEntry(params.id ?? '');
  const memory = word ? state.memory[word.id] : undefined;
  const saved = word ? state.bookmarks.includes(word.id) : false;

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  if (!word) {
    return (
      <V4Screen title="Word" back>
        <EmptyPanel
          icon="magnifying-glass"
          title="That word is not in the curriculum"
          body="Search the dictionary to find one that is."
          action={{ label: 'Open dictionary', onPress: () => pushOnce(router, '/dictionary') }}
        />
      </V4Screen>
    );
  }

  if (!loaded) {
    return (
      <V4Screen
        title="Word"
        back
        maxWidth={760}
        actions={
          <SkeletonGroup label="Loading word actions">
            <View style={{ flexDirection: 'row', gap: 2 }}>
              <SkeletonBlock width={32} height={32} radius={999} />
              <SkeletonBlock width={32} height={32} radius={999} />
            </View>
          </SkeletonGroup>
        }
      >
        <WordSkeleton />
      </V4Screen>
    );
  }

  const view = wordView(state, word.id);
  const status = view.mastered
    ? 'Mastered'
    : view.status === 'new'
      ? 'New'
      : recordStateName(memory);
  const retention = view.retrievability;
  const nextDue = view.due === null ? '—' : view.dueLabel;
  const savedWords = state.bookmarks
    .map((id) => findEntry(id))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  /**
   * One tap saves, and the page says what it did.
   *
   * The bookmark used to be a glyph that filled in with no word, no receipt and
   * no way back (B14). The toast names the word and offers Undo; a refused write
   * is undone in the store, so the mark can never promise more than the device
   * holds.
   */
  const toggleSaved = async () => {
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

  return (
    <V4Screen
      title="Word"
      back
      maxWidth={760}
      overlay={
        toast ? (
          <Toast
            key={toast.message}
            testID="word-toast"
            message={toast.message}
            action={{ label: 'Undo', onPress: toast.undo }}
            onDismiss={() => setToast(null)}
          />
        ) : null
      }
      actions={
        <View style={{ flexDirection: 'row', gap: 2 }}>
          <AudioButton
            text={word.en}
            backText={word.fa}
            small
            onError={setSpeechError}
          />
          <SavedButton saved={saved} onPress={() => void toggleSaved()} />
        </View>
      }
    >
      <View style={{ paddingTop: 8, gap: sectionGap }}>
        {saveError ? (
          <NoticeLine tone="danger" icon="warning-circle" testID="word-save-error">
            {saveError}
          </NoticeLine>
        ) : null}
        {speechError ? (
          <View
            accessibilityRole="alert"
            style={{
              width: '100%',
              paddingHorizontal: 10,
              paddingVertical: 8,
              borderRadius: radii.control,
              backgroundColor: colors.warningSoft,
            }}
          >
            <AppText variant="caption" tone="warning">
              {speechError}
            </AppText>
          </View>
        ) : null}
        <Pane tone="scene" style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <LevelBadge code={word.level} />
            <Tag tone={status === 'Mastered' ? 'success' : status === 'New' ? 'quiet' : 'accent'}>
              {status}
            </Tag>
          </View>
          <AppText variant="display" headingLevel={2} language="en" style={{ letterSpacing: -1 }}>
            {word.en}
          </AppText>
          <AppText variant="title" language="fa" style={{ textAlign: 'left' }}>
            {word.fa}
          </AppText>
          {word.example ? (
            <View style={{ gap: 4, marginTop: 4 }}>
              <Eyebrow>Example</Eyebrow>
              <AppText variant="bodyLg" tone="muted" language="en">
                “{word.example}”
              </AppText>
            </View>
          ) : null}
          {/* The identifier line stays: a word is addressable, and this is the
              id a learner can quote. The bookmark in the app bar owns saving,
              so the second Save button here is gone: one action, one door. */}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Tag>{`${word.level} · ${word.id}`}</Tag>
            {/* The bookmark in the app bar already says the word is saved; the
                phone drops the second tag, the wide layout keeps it. */}
            {!mobile && saved ? <Tag tone="accent" icon="bookmark-simple">Saved</Tag> : null}
          </View>
          {/* A quiet link, not the page's primary action: the button said
              "Practise difficult words" but opened a list, and the entry is the
              page's job (B15). Saving owns the app bar. */}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button
              label="Open Difficult words"
              variant="text"
              size="md"
              onPress={() => pushOnce(router, '/difficult' as never)}
            />
          </View>
        </Pane>

        <Pane style={{ gap: 12 }}>
          <SectionTitle>Memory</SectionTitle>
          {memory?.introducedAt ? (
            <>
              <StatStrip
                items={[
                  { value: count(memory.reps), label: 'Reviews' },
                  {
                    // Null means never assessed: a dash, never "0%".
                    value: retention === null ? '—' : percent(retention),
                    label: 'Chance you recall',
                  },
                  { value: count(memory.lapses), label: 'Times forgotten' },
                  {
                    value: nextDue,
                    label: recordIsDue(memory) ? 'Ready now' : 'Next review',
                  },
                ]}
              />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Tag>{recordStateName(memory)}</Tag>
                <Tag>Last rating {countsOf(memory).lastRating ?? '—'}/4</Tag>
              </View>
              <AppText variant="bodySm" tone="muted">
                “Mastered” means you recalled this word three times and it should stay in memory
                for at least 21 days. It measures memory, not your CEFR level.
              </AppText>
            </>
          ) : (
            <View style={{ gap: 6 }}>
              <AppText variant="body" tone="muted">
                This word has not started yet. A lesson shows it, then asks you to recall it;
                reading alone never counts.
              </AppText>
              <Button
                label="Find its lesson"
                variant="secondary"
                size="md"
                onPress={() => pushOnce(router, '/learn')}
              />
            </View>
          )}
        </Pane>

        <Pane style={{ gap: 2 }}>
          <SectionTitle meta={`${savedWords.length} saved`}>Saved words</SectionTitle>
          {savedWords.length === 0 ? (
            <AppText variant="bodySm" tone="muted" style={{ paddingVertical: 8 }}>
              Bookmark a word and it appears both here and in the Saved list.
            </AppText>
          ) : (
            savedWords.slice(0, 4).map((entry) => (
              <Row
                key={entry.id}
                title={entry.en}
                subtitle={entry.fa}
                subtitleLanguage="fa"
                onPress={() => pushOnce(router, `/word/${entry.id}`)}
              />
            ))
          )}
          <Button
            label="Open saved words"
            variant="text"
            size="md"
            onPress={() => pushOnce(router, '/saved' as never)}
          />
        </Pane>
      </View>
    </V4Screen>
  );
}

function WordSkeleton() {
  const { width } = useWindowDimensions();
  const sectionGap = useSectionGap(18);
  const fourAcross = width >= 700;
  const stackedActions = width < 700;
  return (
    <View style={{ paddingTop: 8, gap: sectionGap }}>
      <SkeletonGroup label="Loading word" gap={sectionGap}>
        <Pane tone="scene" style={{ gap: 12, minHeight: stackedActions ? 384 : 333 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <SkeletonBlock width={44} height={26} radius={9} />
            <SkeletonBlock width={68} height={28} radius={999} />
          </View>
          <SkeletonBlock width="54%" height={54} radius={10} />
          <SkeletonBlock width="38%" height={30} radius={7} />
          <View style={{ gap: 6, marginTop: 4 }}>
            <SkeletonBlock width={58} height={12} radius={4} />
            <SkeletonBlock width="88%" height={16} radius={6} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <SkeletonBlock width={124} height={28} radius={999} />
            <SkeletonBlock width={70} height={28} radius={999} />
          </View>
          <View style={{ flexDirection: stackedActions ? 'column' : 'row', gap: 8 }}>
            <SkeletonBlock width={stackedActions ? '74%' : 206} height={52} radius={14} />
            <SkeletonBlock width={stackedActions ? '58%' : 178} height={stackedActions ? 30 : 44} radius={14} />
          </View>
        </Pane>

        <Pane style={{ gap: 12, minHeight: fourAcross ? 216 : 306 }}>
          <SkeletonBlock width={78} height={22} radius={7} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sectionGap }}>
            {[0, 1, 2, 3].map((stat) => (
              <View
                key={stat}
                style={{ flexGrow: 1, flexBasis: fourAcross ? '20%' : '40%', gap: 6 }}
              >
                <SkeletonBlock width={54} height={30} radius={7} />
                <SkeletonBlock width={62} height={14} radius={4} />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <SkeletonBlock width={64} height={30} radius={999} />
            <SkeletonBlock width={108} height={30} radius={999} />
            <SkeletonBlock width={116} height={30} radius={999} />
          </View>
          <SkeletonText lines={fourAcross ? 2 : 3} lineHeight={14} gap={5} />
        </Pane>

        <Pane style={{ gap: 2 }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              minHeight: 32,
              alignItems: 'center',
            }}
          >
            <SkeletonBlock width={104} height={24} radius={7} />
            <SkeletonBlock width={58} height={14} radius={5} />
          </View>
          {[0, 1, 2, 3].map((row) => (
            <View
              key={row}
              style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <View style={{ flex: 1, gap: 5 }}>
                <SkeletonBlock width="34%" height={14} radius={6} />
                <SkeletonBlock width="24%" height={10} radius={4} />
              </View>
              <SkeletonBlock width={16} height={16} radius={8} />
            </View>
          ))}
          <SkeletonBlock height={44} radius={14} style={{ marginTop: 6 }} />
        </Pane>
      </SkeletonGroup>
    </View>
  );
}
