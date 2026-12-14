import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { goBackOr } from '../../services/navigation';
import { useSettingsStore } from '../../store/useSettingsStore';
import {
  installedLanguages,
  languageIsInstalled,
  primeSpeech,
  speak,
  speakCard,
  stopSpeaking,
} from '../../services/tts';
import { IconButton } from '../../components/IconButton';
import {
  AppText,
  Menu,
  RevealItem,
  Screen,
  ToggleSwitch,
} from '../../components';
import type { MenuAction } from '../../components';
import {
  PageHeader,
  SettingsChapter,
  SettingsFootnote,
  SettingsHero,
  SettingsLine,
} from '../../components/v3';
import { colors } from '../../theme/tokens';
import { v3 } from '../../theme/v3';

const LANGUAGES: { code: string; name: string }[] = [
  { code: 'en-US', name: 'English (en-US)' },
  { code: 'de-DE', name: 'German (de-DE)' },
  { code: 'fr-FR', name: 'French (fr-FR)' },
  { code: 'es-ES', name: 'Spanish (es-ES)' },
  { code: 'fa-IR', name: 'Persian (fa-IR)' },
  { code: 'ja-JP', name: 'Japanese (ja-JP)' },
];

/** A short line in each voice's own language, so a preview sounds natural. */
const SAMPLES: Record<string, string> = {
  'en-US': 'This is how your cards will sound.',
  'de-DE': 'So werden deine Karten klingen.',
  'fr-FR': 'Voici comment vos cartes sonneront.',
  'es-ES': 'Así sonarán tus tarjetas.',
  'fa-IR': 'کارت‌های شما این‌گونه خوانده می‌شوند.',
  'ja-JP': 'カードはこのように読み上げられます。',
};

const sampleFor = (code: string): string => SAMPLES[code] ?? '';

/** The language's own short name, for the sentence about a missing voice. */
const shortLanguageName = (code: string): string =>
  (LANGUAGES.find((language) => language.code === code)?.name ?? code).split(' (')[0] ?? code;

/**
 * What the voice catalogue says, as far as this page can tell.
 *
 * `checking` draws nothing: a sentence that is about to be replaced is worse
 * than no sentence. `unavailable` means the engine has no catalogue at all,
 * which is a different fact from a catalogue that lacks one language.
 */
type Catalogue =
  | { status: 'checking' }
  | { status: 'unavailable' }
  | { status: 'ready'; languages: string[] };

/**
 * Speech — one voice per card side, v3 "Nocturne Focus".
 *
 * The hero reads the pair as one line (EN → FA by default) and its ledger names each half
 * plus what it reads, so the page's subject is legible before any switch. The
 * chapters then hold the three playback switches, the two voices and the sound
 * check as 64px lines in 22px panes.
 *
 * 5.0 adds one thing: each voice row carries its own sample sentence and its own
 * play control, so a choice is audible before it is made. A language with no
 * installed voice is named in words on this page, and its sample is disabled
 * rather than read in another language's voice.
 *
 * Every switch keeps its exact accessible name — the persistence flow and the
 * voice-picker sheet flow query them by name — and the pickers keep the sheet
 * they had, including the height cap on a short window.
 */
export default function TTSSettingsScreen() {
  const router = useRouter();
  const { settings, update } = useSettingsStore();
  const [pickerField, setPickerField] = useState<'front' | 'back' | null>(null);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const [sampleNotice, setSampleNotice] = useState<string | null>(null);
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: 'checking' });
  const frontAnchorRef = useRef<React.ComponentRef<typeof View>>(null);
  const backAnchorRef = useRef<React.ComponentRef<typeof View>>(null);

  // Leaving the screen should never leave a sample talking in the background.
  useEffect(() => () => void stopSpeaking(), []);
  // The preview is a tap on this screen: have the voices in hand before it.
  useEffect(() => {
    if (settings.ttsEnabled) primeSpeech();
  }, [settings.ttsEnabled]);

  const langName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code;
  const shortCode = (code: string) => code.split('-')[0]?.toUpperCase() ?? code;

  const front = settings.ttsFrontVoiceLang;
  const back = settings.ttsBackVoiceLang;
  const frontSample = sampleFor(front);
  const backSample = sampleFor(back);

  const active = pickerField === 'back' ? back : front;

  // Read the catalogue whenever the pair changes, not only on mount: a newly
  // picked back language must be checked before its sample is tapped.
  useEffect(() => {
    let live = true;
    void installedLanguages().then((languages) => {
      if (!live) return;
      setCatalogue(
        languages === null ? { status: 'unavailable' } : { status: 'ready', languages }
      );
    });
    return () => {
      live = false;
    };
  }, [front, back, settings.ttsEnabled]);

  const voiceMissing = (code: string): boolean =>
    catalogue.status === 'ready' && !languageIsInstalled(catalogue.languages, code);

  const missingSentence = (code: string): string =>
    `No ${langName(code)} voice is installed on this device. Add a ${shortLanguageName(
      code
    )} voice in your device settings; Memora will not read ${shortLanguageName(
      code
    )} in another voice.`;

  const languageActions: MenuAction[] = LANGUAGES.map((lang) => ({
    key: lang.code,
    label: lang.name,
    selected: lang.code === active,
    onPress: async () => {
      if (pickerField === 'back') await update({ ttsBackVoiceLang: lang.code });
      else if (pickerField === 'front') await update({ ttsFrontVoiceLang: lang.code });
      setPickerField(null);
    },
  }));

  const previewVoices = async () => {
    setPreviewNotice(null);
    setSampleNotice(null);
    if (!settings.ttsEnabled) {
      setPreviewNotice('Text-to-Speech is off. Turn it on to preview the voices.');
      return;
    }
    const result = await speakCard({
      frontText: frontSample,
      backText: backSample,
      frontLanguage: front,
      backLanguage: back,
      wholeCard: true,
    });
    if (!result.ok && result.reason !== 'cancelled' && result.reason !== 'disabled') {
      setPreviewNotice(result.message ?? 'The speech engine could not play the samples.');
    }
  };

  // One sample, in its own language. The controller refuses a language it has
  // no voice for, so this can never fall back to English.
  const playSample = async (code: string) => {
    setSampleNotice(null);
    if (!settings.ttsEnabled) {
      setSampleNotice('Text-to-Speech is off. Turn it on to hear a sample.');
      return;
    }
    const result = await speak({ text: sampleFor(code), language: code });
    if (!result.ok && result.reason !== 'cancelled' && result.reason !== 'disabled') {
      setSampleNotice(result.message ?? 'The speech engine could not play this sample.');
    }
  };

  const ledger = [
    { label: 'Front', value: shortCode(front) },
    { label: 'Back', value: shortCode(back) },
    { label: 'Reads', value: settings.ttsReadWholeCard ? 'Whole card' : 'Front only' },
  ];

  return (
    <Screen
      scroll
      gutter
      header={
        <PageHeader title="Speech" back onBack={() => goBackOr(router, '/settings')} />
      }
    >
      {/* No tail of its own: the shell ends a route that has no dock with the
          safe-area inset plus one gutter step, and a page must not add a second. */}
      <View>
        <View style={{ gap: 28 }}>
          <RevealItem index={0}>
            <SettingsHero
              testID="tts-hero"
              eyebrow="Voice"
              status={{
                label: settings.ttsEnabled ? 'On this device' : 'Muted',
                tone: settings.ttsEnabled ? 'success' : 'muted',
              }}
              title={`${shortCode(front)} → ${shortCode(back)}`}
              description="One card, two voices. Each side is read in the language it was written in — by the speech engine already on this device."
              ledger={ledger}
            />
          </RevealItem>

          <RevealItem index={1}>
            <SettingsChapter label="Playback">
              <SettingsLine
                icon="user-sound"
                title="Text-to-Speech"
                subtitle={
                  settings.ttsEnabled
                    ? 'Reads each word aloud as its card opens'
                    : 'Off — cards stay silent'
                }
                trailing={
                  <ToggleSwitch
                    value={settings.ttsEnabled}
                    onToggle={(v) => update({ ttsEnabled: v })}
                    accessibilityLabel="Text-to-Speech"
                  />
                }
              />
              <SettingsLine
                icon="speaker-high"
                title="Read entire card"
                subtitle="Front, then back, in one pass"
                trailing={
                  <ToggleSwitch
                    value={settings.ttsReadWholeCard}
                    onToggle={(v) => update({ ttsReadWholeCard: v })}
                    accessibilityLabel="Read Entire Card"
                  />
                }
              />
              <SettingsLine
                icon="play-circle"
                title="Automatic playback"
                subtitle="In listening practice, plays the prompt as soon as it appears"
                trailing={
                  <ToggleSwitch
                    value={settings.ttsAutoPlay}
                    onToggle={(v) => update({ ttsAutoPlay: v })}
                    accessibilityLabel="Automatic Playback"
                  />
                }
                last
              />
            </SettingsChapter>
          </RevealItem>

          <RevealItem index={2}>
            <SettingsChapter label="Voices">
              <View ref={frontAnchorRef} collapsable={false}>
                <SettingsLine
                  icon="translate"
                  tone={colors.info}
                  title="Front language"
                  subtitle="Used for every front card and audio button"
                  value={langName(front)}
                  onPress={() => setPickerField('front')}
                  ariaExpanded={pickerField === 'front'}
                  ariaHasPopup="menu"
                />
              </View>
              <SampleLine
                code={front}
                sample={frontSample}
                playLabel={`Play ${shortLanguageName(front)} sample`}
                disabled={voiceMissing(front)}
                onPress={() => void playSample(front)}
              />
              <View ref={backAnchorRef} collapsable={false}>
                <SettingsLine
                  icon="translate"
                  tone={colors.info}
                  title="Back language"
                  subtitle="Used for the back half of a whole card"
                  value={langName(back)}
                  onPress={() => setPickerField('back')}
                  ariaExpanded={pickerField === 'back'}
                  ariaHasPopup="menu"
                  last
                />
              </View>
              <SampleLine
                code={back}
                sample={backSample}
                playLabel={`Play ${shortLanguageName(back)} sample`}
                disabled={voiceMissing(back)}
                onPress={() => void playSample(back)}
                last
              />

              {catalogue.status === 'unavailable' ? (
                <View style={{ paddingHorizontal: 16, paddingBottom: 14 }} testID="tts-voice-status">
                  <AppText variant="bodySm" tone="warning">
                    Speech is unavailable on this device.
                  </AppText>
                </View>
              ) : null}
              {catalogue.status === 'ready'
                ? [front, back]
                    .filter((code, index, all) => all.indexOf(code) === index)
                    .filter((code) => voiceMissing(code))
                    .map((code) => (
                      <View
                        key={code}
                        style={{ paddingHorizontal: 16, paddingBottom: 14 }}
                        testID={`tts-missing-${code}`}
                      >
                        <AppText variant="bodySm" tone="warning">
                          {missingSentence(code)}
                        </AppText>
                      </View>
                    ))
                : null}
              {sampleNotice ? (
                <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
                  <AppText variant="bodySm" tone="warning" accessibilityLiveRegion="polite">
                    {sampleNotice}
                  </AppText>
                </View>
              ) : null}
            </SettingsChapter>
          </RevealItem>

          <RevealItem index={3}>
            <SettingsChapter label="Sound check">
              <SettingsLine
                icon="play"
                tone={colors.success}
                title="Preview voices"
                subtitle="Hear a sample in both languages — front first, then back"
                value="Play"
                onPress={() => void previewVoices()}
                last
              />
              {previewNotice ? (
                <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
                  <AppText variant="bodySm" tone="warning">
                    {previewNotice}
                  </AppText>
                </View>
              ) : null}
            </SettingsChapter>
          </RevealItem>

          <SettingsFootnote icon="headphones">
            Speech uses the voices installed on this device. If a language has no installed voice,
            Memora says so instead of reading it in another voice. Memora does not upload your
            cards.
          </SettingsFootnote>
        </View>
      </View>

      <Menu
        open={pickerField !== null}
        onClose={() => setPickerField(null)}
        anchorRef={pickerField === 'back' ? backAnchorRef : frontAnchorRef}
        label={pickerField === 'back' ? 'Back language' : 'Front language'}
        title={pickerField === 'back' ? 'Back language' : 'Front language'}
        subtitle={
          pickerField === 'back'
            ? 'Used for the back half when a whole card is read.'
            : 'Used for every front card and the samples.'
        }
        actions={languageActions}
        width={300}
      />
    </Screen>
  );
}

/**
 * The sample for one voice: its own sentence, and a 44px control that says it.
 *
 * The sentence is tagged with its language, so a Persian sample renders right to
 * left and a screen reader reads it in Persian. A missing voice disables only
 * this control, and the chapter names the reason in words.
 */
function SampleLine({
  code,
  sample,
  playLabel,
  disabled,
  onPress,
  last = false,
}: {
  code: string;
  sample: string;
  playLabel: string;
  disabled: boolean;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingBottom: last ? 14 : 10,
        paddingTop: 2,
      }}
    >
      <AppText
        variant="bodySm"
        tone="muted"
        language={code}
        numberOfLines={2}
        style={{ flex: 1, minWidth: 0, textAlign: 'left' }}
      >
        {sample}
      </AppText>
      <IconButton
        icon="play"
        size="md"
        accessibilityLabel={playLabel}
        disabled={disabled}
        onPress={onPress}
      />
    </View>
  );
}
