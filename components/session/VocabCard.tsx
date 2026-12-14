/**
 * The immersive new-word card.
 *
 * It fills the session's content area between the progress rail and the bottom
 * action dock — flex-based, so it is the same card on a 320px phone, in
 * landscape, on a tablet, on a desktop column and in an installed PWA. It never
 * measures the viewport itself and never carries a fixed height: the card takes
 * the space the shell gives it, and when the content is taller than that space
 * the card scrolls internally, leaving the Continue button exactly where it was.
 *
 * Content order is fixed and non-negotiable: label, headword, pronunciation,
 * bookmark, part-of-speech badge, CEFR level, the Persian meaning *of the
 * headword only*, then the English examples with their own audio controls, then
 * the existing learning-state indicator. The examples stay entirely English —
 * translating them would turn a reading exercise into a parallel text.
 */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AppText } from '../AppText';
import { IconButton } from '../IconButton';
import { Pane, Eyebrow, LevelBadge, SavedButton } from '../v4';
import { GrammarText } from './GrammarText';
import { useSpeechPlayback } from '../../hooks/useSpeechPlayback';
import { createCardSpeech } from '../../services/speech/card-speech';
import {
  alpha,
  colors,
  fills,
  grammarColors,
  iconSize,
  radii,
  spacing,
  typography,
} from '../../theme/tokens';
import { GRAMMAR_LABELS, type GrammarRole } from '../../services/engines/grammar';
import { examplesOf, grammarRoleOf } from '../../services/engines/vocabCard';
import type { VocabWord } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
import { recordStateName } from '../../services/memory/model/record';

function PosBadge({ role }: { role: GrammarRole }) {
  const tone = grammarColors[role];
  return (
    <View
      testID="pos-badge"
      style={{
        backgroundColor: alpha(tone, 0.14),
        borderRadius: radii.pill,
        paddingHorizontal: 10,
        paddingVertical: 4,
        alignSelf: 'flex-start',
      }}
    >
      <AppText variant="caption" weight="semibold" style={{ color: tone }}>
        {GRAMMAR_LABELS[role]}
      </AppText>
    </View>
  );
}

export function VocabCard({
  word,
  revealed,
  memory,
  saved,
  onSave,
  rate,
}: {
  word: VocabWord;
  revealed: boolean;
  memory?: EngineRecord;
  saved: boolean;
  onSave: () => void;
  /** The learner's configured English rate, when the store has one. */
  rate?: number;
}) {
  const speech = useSpeechPlayback({ rate });
  const [offNotice, setOffNotice] = useState<string | null>(null);
  const role = grammarRoleOf(word);
  const examples = examplesOf(word);
  const wordKey = `${word.id}:word`;
  // The card reads its own word as it opens — once, and never on the reveal.
  // The gate is keyed by the card, so the re-renders an answer causes cannot
  // read it a second time, and a card shown while speech is off is still
  // unread if the learner turns speech on with it open.
  const autoRead = useRef(createCardSpeech());
  // A new card starts silent: the previous card's sentence must never leak into
  // the next question, which is the same rule the answer reveal follows.
  const previous = useRef(word.id);
  useEffect(() => {
    const changed = previous.current !== word.id;
    previous.current = word.id;
    if (changed) speech.stop();
    if (!autoRead.current.opened(word.id, speech.enabled)) return;
    speech.play({ key: wordKey, text: word.en });
  }, [word.id, word.en, wordKey, speech]);

  const speakingWord = speech.active === wordKey;

  return (
    <View testID="vocab-card" style={{ flex: 1, minHeight: 0 }}>
      <Pane tone="scene" style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: 0 }}>
        <ScrollView
          testID="vocab-card-scroll"
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: spacing.cardPad, gap: 14 }}
          // A scrollable region must be reachable from the keyboard; the card is
          // taller than its box on a short screen.
          focusable
          showsVerticalScrollIndicator={false}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Eyebrow>New word</Eyebrow>
            <View style={{ flexDirection: 'row', gap: 2, alignItems: 'center' }}>
              <IconButton
                icon={speech.enabled ? 'speaker-high' : 'speaker-slash'}
                size="md"
                active={speakingWord}
                accessibilityLabel={
                  !speech.enabled
                    ? 'Play pronunciation — Text-to-Speech is off'
                    : speakingWord
                      ? 'Stop pronunciation'
                      : `Play pronunciation of ${word.en}`
                }
                onPress={() => {
                  if (!speech.enabled) {
                    // Never a dead control: a press that cannot speak says why.
                    setOffNotice(
                      'Text-to-Speech is off. Turn it on in Settings to hear this word.'
                    );
                    return;
                  }
                  setOffNotice(null);
                  if (speakingWord) speech.stop();
                  else speech.play({ key: wordKey, text: word.en });
                }}
              />
              <SavedButton saved={saved} onPress={onSave} />
            </View>
          </View>

          <AppText
            variant="display"
            headingLevel={1}
            language="en"
            style={{ letterSpacing: -1 }}
            testID="vocab-headword"
          >
            {word.en}
          </AppText>

          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <PosBadge role={role} />
            <LevelBadge code={word.level} />
          </View>

          {revealed ? (
            <AppText
              variant="title"
              language="fa"
              style={{ textAlign: 'left' }}
              testID="vocab-meaning"
            >
              {word.fa}
            </AppText>
          ) : (
            // The hidden state keeps the meaning's line box: one quiet bar at
            // the title's own height, and a caption that no longer repeats the
            // instruction twice.
            <View
              style={{ minHeight: typography.title.lineHeight, justifyContent: 'center', gap: 6 }}
              testID="vocab-meaning-hidden"
            >
              <View
                style={{ height: 12, width: '58%', borderRadius: radii.pill, backgroundColor: fills.tile }}
              />
            </View>
          )}

          {revealed
            ? examples.map((example) => {
                const playing = speech.active === example.key;
                return (
                  <View key={example.key} style={{ gap: 6 }} testID={`example-${example.label}`}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <AppText variant="label" tone="tertiary" style={{ letterSpacing: 0.8 }}>
                        {example.label}
                      </AppText>
                      <IconButton
                        icon={speech.enabled ? 'speaker-high' : 'speaker-slash'}
                        size="sm"
                        active={playing}
                        disabled={!speech.enabled}
                        glyphSize={iconSize.sm}
                        accessibilityLabel={
                          !speech.enabled
                            ? `Play ${example.label} — Text-to-Speech is off`
                            : playing
                              ? `Stop ${example.label}`
                              : `Play ${example.label}`
                        }
                        onPress={() =>
                          playing
                            ? speech.stop()
                            : speech.play({ key: example.key, text: example.text })
                        }
                      />
                    </View>
                    <GrammarText
                      text={example.text}
                      span={example.span}
                      variant="bodySm"
                      testID={`example-text-${example.label}`}
                    />
                  </View>
                );
              })
            : null}

          {speech.error || offNotice ? (
            <View
              testID="vocab-audio-notice"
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
                {speech.error ?? offNotice}
              </AppText>
            </View>
          ) : null}

          {/*
           * Three state pills and a decorative brain used to sit under the
           * card. The same facts read as one quiet line, so the word keeps the
           * visual weight and the card stops carrying a second label row.
           */}
          <View style={{ marginTop: 'auto' }}>
            <AppText variant="caption" tone="tertiary">
              {memory
                ? `${recordStateName(memory)} · ${memory.reps} ${memory.reps === 1 ? 'review' : 'reviews'}${
                    memory.lapses > 0 ? ` · ${memory.lapses} lapses` : ''
                  }`
                : 'Introduced now'}
            </AppText>
          </View>
        </ScrollView>
      </Pane>
    </View>
  );
}
