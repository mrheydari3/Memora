/**
 * Settings — a secondary destination inside Profile.
 *
 * Grouped by the learner's mental model (learning, pronunciation, feedback,
 * accessibility, offline, data) instead of by implementation. Scheduling
 * parameters stay internal: the desired retention and learning steps are shown
 * as facts, not as knobs, because a vocabulary learner has no reason to tune
 * FSRS.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { AppBar, PageFooter } from '../ui/shell';
import { Button, KeyValue, Pane, Pill, Segmented, Sheet, T, Toast, Toggle, useToast } from '../ui/core';
import { Icon } from '../ui/Icon';
import { CURRICULUM_TOTALS, LEVELS, toneForLevel } from '../lib/curriculum';
import { count } from '../lib/format';
import { FSRS_PRESET } from '../lib/memory';
import { englishVoiceAvailable, speak, speechSupported, voiceOptions } from '../lib/platform';
import { navigate } from '../lib/router';
import { overview } from '../lib/stats';
import { STORAGE_KEY, storageSummary, useApp } from '../lib/store';
import type { LevelCode } from '../lib/types';

export function SettingsScreen() {
  const { state, actions } = useApp();
  const view = useMemo(() => overview(state), [state]);

  return (
    <>
      <AppBar title="Settings" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-6">
          <span className="eyebrow">Learning</span>
          <div className="row between gap-8">
            <T size="body">Starting level</T>
            <span className="row gap-6">
              <span
                className="level-badge"
                style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(state.prefs.level)})` }}
              >
                {state.prefs.level}
              </span>
              <T size="bodySm" tone="muted">
                {LEVELS.find((level) => level.code === state.prefs.level)?.name}
              </T>
            </span>
          </div>
          <KeyValue label="Daily new words" value={`${view.newToday} / ${state.prefs.dailyNewGoal}`} />
          <KeyValue label="Daily review limit" value={`${state.prefs.dailyReviewLimit} words`} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/settings/learning')}>
            Learning preferences
          </button>
        </Pane>

        <div className="mt-16">
          <T size="label" tone="tertiary" className="eyebrow">
            Pronunciation
          </T>
          <Pane className="mt-8 col gap-2">
            <KeyValue
              label="Voice"
              value={state.prefs.voice === 'en-GB' ? 'English (UK)' : 'English (US)'}
              hint="Reads English words and example sentences"
            />
            <div className="row between">
              <span className="t-body">Speech rate</span>
              <span className="tabnum strong">{state.prefs.speechRate.toFixed(1)}×</span>
            </div>
            <Toggle
              label="Speak automatically"
              description="Play a new word as it appears."
              checked={state.prefs.autoPronounce}
              onChange={(value) => actions.setPrefs({ autoPronounce: value })}
            />
            <Button variant="secondary" size="sm" onClick={() => navigate('/settings/pronunciation')}>
              Pronunciation settings
            </Button>
          </Pane>
        </div>

        <div className="mt-16">
          <T size="label" tone="tertiary" className="eyebrow">
            Feedback
          </T>
          <Pane className="mt-8 col gap-2">
            <Toggle
              label="Sound effects"
              description="A short cue for correct and incorrect answers."
              checked={state.prefs.sound}
              onChange={(value) => actions.setPrefs({ sound: value })}
            />
            <Toggle
              label="Haptic feedback"
              description="Vibration on supported devices only."
              checked={state.prefs.haptics}
              onChange={(value) => actions.setPrefs({ haptics: value })}
            />
            <Toggle
              label="Reduced motion"
              description="Removes entrance and reveal animations."
              checked={state.prefs.reducedMotion}
              onChange={(value) => {
                actions.setPrefs({ reducedMotion: value });
                document.documentElement.dataset.reducedMotion = String(value);
              }}
            />
          </Pane>
        </div>

        <div className="mt-16">
          <T size="label" tone="tertiary" className="eyebrow">
            Offline and data
          </T>
          <div className="col gap-2 mt-8">
            <button type="button" className="listrow" onClick={() => navigate('/settings/offline')}>
              <span className="listrow__tile">
                <Icon name="download" size="var(--m-icon-lg)" />
              </span>
              <span className="listrow__body col gap-2">
                <span className="t-body strong">Offline and installation</span>
                <span className="t-caption tertiary">
                  {state.prefs.offlineCache ? 'Cached on this device' : 'Caching off'}
                </span>
              </span>
              <Icon name="chevron-right" size="var(--m-icon-md)" />
            </button>
            <button type="button" className="listrow" onClick={() => navigate('/settings/backup')}>
              <span className="listrow__tile">
                <Icon name="shield" size="var(--m-icon-lg)" />
              </span>
              <span className="listrow__body col gap-2">
                <span className="t-body strong">Backup and restore</span>
                <span className="t-caption tertiary">Export or validate a local copy</span>
              </span>
              <Icon name="chevron-right" size="var(--m-icon-md)" />
            </button>
            <button type="button" className="listrow" onClick={() => navigate('/about')}>
              <span className="listrow__tile">
                <Icon name="info" size="var(--m-icon-lg)" />
              </span>
              <span className="listrow__body col gap-2">
                <span className="t-body strong">About Memora</span>
                <span className="t-caption tertiary">Version, curriculum source, limits</span>
              </span>
              <Icon name="chevron-right" size="var(--m-icon-md)" />
            </button>
          </div>
        </div>

        <T size="caption" tone="tertiary" className="mt-20 break">
          Review scheduling uses FSRS-6 with {Math.round(FSRS_PRESET.requestRetention * 100)}% target
          retention and {FSRS_PRESET.learningSteps.join(' / ')} learning steps. These stay internal
          in this prototype.
        </T>
        <PageFooter />
      </div>
    </>
  );
}

export function PronunciationScreen() {
  const { state, actions } = useApp();
  const [voices, setVoices] = useState<{ id: string; label: string; lang: string }[]>([]);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [toast, showToast] = useToast();

  useEffect(() => {
    let alive = true;
    void englishVoiceAvailable().then((value) => {
      if (alive) setAvailable(value);
    });
    void voiceOptions().then((list) => {
      if (alive) setVoices(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <AppBar title="Pronunciation" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-10">
          <span className="eyebrow">Accent</span>
          <Segmented
            label="English accent"
            value={state.prefs.voice}
            onChange={(value) => actions.setPrefs({ voice: value })}
            options={[
              { value: 'en-US', label: 'US English' },
              { value: 'en-GB', label: 'UK English' },
            ]}
          />
          <T size="caption" tone="tertiary" className="break">
            The accent picks the voice the device speaks with. If the device has no matching voice,
            playback falls back to any English voice rather than staying silent.
          </T>
        </Pane>

        <div className="mt-20 col gap-14">
          <div className="col gap-8">
            <div className="row between">
              <T size="body" className="strong">
                Speech rate
              </T>
              <span className="tabnum strong">{state.prefs.speechRate.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.2}
              step={0.1}
              value={state.prefs.speechRate}
              aria-label="Speech rate"
              onChange={(event) => actions.setPrefs({ speechRate: Number(event.target.value) })}
              style={{ width: '100%', accentColor: 'var(--m-color-primary)' }}
            />
            <div className="row between t-caption tertiary">
              <span>Slower</span>
              <span>Natural</span>
            </div>
          </div>

          <Toggle
            label="Speak automatically"
            description="Play the word when it appears in a lesson."
            checked={state.prefs.autoPronounce}
            onChange={(value) => actions.setPrefs({ autoPronounce: value })}
          />

          <Button
            variant="secondary"
            icon="volume"
            onClick={async () => {
              const ok = await speak('Vocabulary is remembered by retrieving it.', {
                lang: state.prefs.voice,
                rate: state.prefs.speechRate,
              });
              showToast(ok ? 'Playing a sample' : 'Speech is unavailable on this device');
            }}
          >
            Play a sample
          </Button>

          <Pane className="col gap-8">
            <div className="row between">
              <T size="body" className="strong">
                Device voices
              </T>
              {available === null ? <Pill>Checking…</Pill> : available ? <Pill tone="success">{voices.length} English</Pill> : <Pill tone="warning">None</Pill>}
            </div>
            {voices.length === 0 ? (
              <T size="bodySm" tone="muted" className="break">
                {speechSupported()
                  ? 'No English voice is installed, or the browser hides its voice list. Pronunciation buttons stay visible and explain that audio is unavailable.'
                  : 'This browser does not support speech synthesis. Every pronunciation control degrades to a labelled, non-blocking state.'}
              </T>
            ) : (
              voices.slice(0, 8).map((voice) => (
                <div className="row between t-body-sm" key={voice.id}>
                  <span className="break">{voice.label}</span>
                  <span className="tertiary tabnum">{voice.lang}</span>
                </div>
              ))
            )}
          </Pane>

          <T size="caption" tone="tertiary" className="break">
            Offline speech depends on the device. Voices that require a network connection will not
            speak while offline; the prototype never promises otherwise.
          </T>
        </div>
        <PageFooter />
        <Toast message={toast} />
      </div>
    </>
  );
}

export function LearningPreferencesScreen() {
  const { state, actions } = useApp();
  const view = useMemo(() => overview(state), [state]);
  const [custom, setCustom] = useState(String(state.prefs.dailyNewGoal));

  const goals = [
    { value: 5, label: 'Casual', hint: '5 new words' },
    { value: 10, label: 'Regular', hint: '10 new words' },
    { value: 20, label: 'Intensive', hint: '20 new words' },
  ];

  return (
    <>
      <AppBar title="Learning preferences" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-12">
          <span className="eyebrow">Starting level</span>
          <T size="bodySm" tone="muted" className="break">
            A preference, not a placement result. You can open any level at any time; this one is
            simply where the path starts.
          </T>
          <div className="row gap-6 wrap">
            {LEVELS.map((level) => (
              <button
                key={level.code}
                type="button"
                className={`chip ${state.prefs.level === level.code ? 'chip--active' : ''}`}
                aria-pressed={state.prefs.level === level.code}
                onClick={() => actions.setPrefs({ level: level.code as LevelCode })}
              >
                <span
                  className="level-dot"
                  style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level.code)})` }}
                />
                {level.code} · {level.name}
              </button>
            ))}
          </div>
        </Pane>

        <div className="mt-20">
          <T size="headline" as="h2">
            Daily new words
          </T>
          <div className="col gap-8 mt-8">
            {goals.map((goal) => (
              <button
                key={goal.value}
                type="button"
                className="listrow"
                aria-pressed={state.prefs.dailyNewGoal === goal.value}
                onClick={() => {
                  actions.setPrefs({ dailyNewGoal: goal.value });
                  setCustom(String(goal.value));
                }}
              >
                <span className="listrow__tile">
                  <Icon
                    name={state.prefs.dailyNewGoal === goal.value ? 'check' : 'target'}
                    size="var(--m-icon-lg)"
                  />
                </span>
                <span className="listrow__body col gap-2">
                  <span className="t-body strong">{goal.label}</span>
                  <span className="t-caption tertiary">{goal.hint} a day</span>
                </span>
                {state.prefs.dailyNewGoal === goal.value ? <Pill tone="accent">Selected</Pill> : null}
              </button>
            ))}
          </div>

          <div className="field mt-12">
            <label htmlFor="custom-goal" className="t-body-sm muted" style={{ whiteSpace: 'nowrap' }}>
              Custom
            </label>
            <input
              id="custom-goal"
              type="number"
              min={1}
              max={60}
              value={custom}
              inputMode="numeric"
              onChange={(event) => {
                setCustom(event.target.value);
                const value = Number(event.target.value);
                if (Number.isFinite(value) && value >= 1 && value <= 60) {
                  actions.setPrefs({ dailyNewGoal: Math.round(value) });
                }
              }}
            />
            <span className="t-caption tertiary">words / day</span>
          </div>
        </div>

        <div className="mt-20">
          <T size="headline" as="h2">
            Daily review limit
          </T>
          <Pane className="mt-8 row between gap-12">
            <div className="col gap-2">
              <T size="body" className="strong">
                {state.prefs.dailyReviewLimit} reviews
              </T>
              <T size="caption" tone="tertiary">
                Caps a single day's queue. Overdue words beyond the cap stay overdue.
              </T>
            </div>
            <div className="row gap-6">
              <button
                type="button"
                className="iconbtn iconbtn--filled"
                aria-label="Lower the review limit"
                onClick={() =>
                  actions.setPrefs({ dailyReviewLimit: Math.max(10, state.prefs.dailyReviewLimit - 10) })
                }
              >
                <Icon name="close" size="var(--m-icon-md)" />
              </button>
              <button
                type="button"
                className="iconbtn iconbtn--filled"
                aria-label="Raise the review limit"
                onClick={() =>
                  actions.setPrefs({ dailyReviewLimit: Math.min(200, state.prefs.dailyReviewLimit + 10) })
                }
              >
                <Icon name="check" size="var(--m-icon-md)" />
              </button>
            </div>
          </Pane>
        </div>

        <Pane className="mt-20 col gap-6">
          <span className="eyebrow">Effect on your plan</span>
          <KeyValue label="Due today" value={`${view.due} words`} />
          <KeyValue label="New words left today" value={`${view.goalRemaining} words`} />
          <KeyValue
            label="Scheduled this week"
            value={`${view.forecast.reduce((sum, day) => sum + day.count, 0)} reviews`}
          />
          <T size="caption" tone="tertiary" className="break">
            Changing the goal affects today's plan immediately. It does not change any word's
            schedule.
          </T>
        </Pane>
        <PageFooter />
      </div>
    </>
  );
}

export function OfflineScreen() {
  const { state, actions } = useApp();
  const [toast, showToast] = useToast();

  return (
    <>
      <AppBar title="Offline and installation" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-10">
          <div className="row between">
            <span className="eyebrow">This device</span>
            <Pill tone={state.prefs.offlineCache ? 'success' : 'locked'}>
              {state.prefs.offlineCache ? 'Available offline' : 'Not cached'}
            </Pill>
          </div>
          <T size="bodySm" tone="muted" className="break">
            The full curriculum, your queue and your progress live on this device. A lesson, a
            review or a dictionary search never needs a request.
          </T>
          <Toggle
            label="Keep a local copy"
            description="Simulated in the prototype; the production app registers a versioned service worker."
            checked={state.prefs.offlineCache}
            onChange={(value) => actions.setPrefs({ offlineCache: value })}
          />
          <Toggle
            label="Simulate offline now"
            description="Shows every screen with no connection."
            checked={state.simulatedOffline}
            onChange={(value) => actions.setOffline(value)}
          />
        </Pane>

        <div className="mt-20">
          <T size="headline" as="h2">
            What works offline
          </T>
          <Pane className="mt-8 col gap-8">
            {[
              'All 60 lessons in the bundled curriculum',
              'Scheduled reviews and interval previews',
              'All nine practice modes',
              'English and Persian dictionary search',
              'Your progress, streak and settings',
              'Exporting a backup file',
            ].map((line) => (
              <div className="row gap-8" key={line}>
                <Icon name="check" size="var(--m-icon-md)" className="accent" />
                <span className="t-body-sm break">{line}</span>
              </div>
            ))}
          </Pane>
        </div>

        <div className="mt-20">
          <T size="headline" as="h2">
            What does not
          </T>
          <Pane className="mt-8 col gap-8">
            {[
              'Speech voices that require a network connection',
              'Nothing else — there is no account, sync or server',
            ].map((line) => (
              <div className="row gap-8" key={line}>
                <Icon name="alert" size="var(--m-icon-md)" className="tertiary" />
                <span className="t-body-sm break">{line}</span>
              </div>
            ))}
          </Pane>
        </div>

        <Button
          className="mt-20"
          block
          variant="secondary"
          onClick={() =>
            showToast(
              'The prototype does not register a service worker. Installation is a Stage Two deliverable.'
            )
          }
        >
          Install app
        </Button>
        <T size="caption" tone="tertiary" className="mt-8 break">
          The prototype deliberately ships no service worker and no cache, so it cannot interfere
          with the production app's caches on the same origin.
        </T>
        <PageFooter />
        <Toast message={toast} />
      </div>
    </>
  );
}

export function BackupScreen() {
  const { state, actions } = useApp();
  const [toast, showToast] = useToast();
  const [importText, setImportText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'reset' | 'wipe' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([actions.exportBackup()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `memora-4-prototype-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported');
  };

  const restore = (text: string) => {
    const result = actions.importBackup(text);
    setMessage(result.message);
    if (result.ok) showToast('Backup restored');
  };

  return (
    <>
      <AppBar title="Backup and restore" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-10">
          <span className="eyebrow">Local data</span>
          <T size="bodySm" tone="muted" className="break">
            Memora has no account and no cloud. A backup is the only way to move progress between
            browsers.
          </T>
          <KeyValue label="Storage" value={storageSummary(state)} />
          <KeyValue label="Namespace" value={<code className="t-caption">{STORAGE_KEY}</code>} />
          <Button block icon="download" onClick={download}>
            Export backup
          </Button>
        </Pane>

        <div className="mt-20">
          <T size="headline" as="h2">
            Restore
          </T>
          <T size="bodySm" tone="muted" className="mt-4">
            The file is validated before anything is replaced. An invalid file changes nothing.
          </T>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label="Choose a backup file"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              restore(await file.text());
              event.target.value = '';
            }}
          />
          <div className="row gap-8 mt-8 wrap">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              Choose a file
            </Button>
          </div>

          <label htmlFor="import-json" className="t-caption tertiary mt-12" style={{ display: 'block' }}>
            Or paste a backup
          </label>
          <textarea
            id="import-json"
            value={importText}
            onChange={(event) => setImportText(event.target.value)}
            rows={4}
            className="break"
            style={{
              width: '100%',
              marginTop: 6,
              padding: 12,
              borderRadius: 'var(--radius-control)',
              background: 'var(--m-fill-control)',
              border: '1px solid color-mix(in srgb, var(--m-color-outline) 26%, transparent)',
              color: 'var(--m-color-on-surface)',
              fontFamily: 'monospace',
              fontSize: 12,
            }}
            placeholder='{"version":1, …}'
          />
          <Button
            variant="secondary"
            size="sm"
            className="mt-8"
            disabled={importText.trim().length === 0}
            onClick={() => restore(importText)}
          >
            Validate and restore
          </Button>
          {message ? (
            <T size="bodySm" className="mt-8" tone={message.includes('restored') ? 'success' : 'danger'}>
              {message}
            </T>
          ) : null}
        </div>

        <div className="mt-24">
          <T size="headline" as="h2">
            Reset
          </T>
          <div className="col gap-8 mt-8">
            <button type="button" className="listrow" onClick={() => setConfirm('reset')}>
              <span className="listrow__tile" style={{ color: 'var(--m-color-warning)' }}>
                <Icon name="refresh" size="var(--m-icon-lg)" />
              </span>
              <span className="listrow__body col gap-2">
                <span className="t-body strong">Reset learning progress</span>
                <span className="t-caption tertiary">Keeps settings, clears memory and history</span>
              </span>
            </button>
            <button type="button" className="listrow" onClick={() => setConfirm('wipe')}>
              <span className="listrow__tile" style={{ color: 'var(--m-color-error)' }}>
                <Icon name="trash" size="var(--m-icon-lg)" />
              </span>
              <span className="listrow__body col gap-2">
                <span className="t-body strong">Reset the prototype</span>
                <span className="t-caption tertiary">Everything, including settings</span>
              </span>
            </button>
          </div>
        </div>

        <Sheet
          open={confirm !== null}
          onClose={() => setConfirm(null)}
          title={confirm === 'wipe' ? 'Reset everything?' : 'Reset progress?'}
          center
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                block
                onClick={() => {
                  if (confirm === 'wipe') {
                    actions.reset();
                    setConfirm(null);
                    navigate('/onboarding');
                  } else {
                    actions.resetProgress();
                    setConfirm(null);
                    showToast('Learning progress cleared');
                  }
                }}
              >
                {confirm === 'wipe' ? 'Reset prototype' : 'Reset progress'}
              </Button>
            </>
          }
        >
          <T size="body" className="break">
            {confirm === 'wipe'
              ? 'This removes the prototype record, settings included. It cannot be undone unless you exported a backup.'
              : 'Your memory records, reviews, mistakes, bookmarks and lessons are removed. Settings and the curriculum stay.'}
          </T>
        </Sheet>
        <PageFooter />
        <Toast message={toast} />
      </div>
    </>
  );
}

export function AboutScreen() {
  return (
    <>
      <AppBar title="About Memora" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-12">
          <div className="row gap-12">
            <img src="./brand/logo-color-128.png" alt="" width={48} height={48} style={{ borderRadius: 14 }} />
            <div className="col gap-2">
              <T size="headline" as="h1">
                Memora 4.0
              </T>
              <T size="bodySm" tone="muted">
                Stage One prototype · version 4.0.0-prototype.1
              </T>
            </div>
          </div>
          <T size="body" tone="muted" className="break">
            A dedicated English → Persian vocabulary platform: a fixed A1–C1 curriculum, FSRS-6
            scheduling, and offline-first learning. No decks to build, no account, no subscription.
          </T>
          <Pill tone="warning">Prototype — not the production app</Pill>
        </Pane>

        <div className="mt-20 col gap-14">
          <Pane className="col gap-8">
            <span className="eyebrow">Curriculum</span>
            <KeyValue label="Words in full curriculum" value={count(CURRICULUM_TOTALS.full)} />
            <KeyValue label="Words in this prototype" value={count(CURRICULUM_TOTALS.fixture)} />
            <KeyValue label="Levels" value="A1 · A2 · B1 · B2 · C1" />
            <KeyValue
              label="Lessons"
              value={`${CURRICULUM_TOTALS.lessons} · ${count(CURRICULUM_TOTALS.fixture / CURRICULUM_TOTALS.lessons)} words each`}
            />
            <T size="caption" tone="tertiary" className="break">
              Extracted verbatim from the bundled b-amooz CEFR wordlists already shipped in the
              repository. English headword, Persian gloss and one example sentence only.
            </T>
          </Pane>

          <Pane className="col gap-8">
            <span className="eyebrow">What this is not</span>
            <T size="bodySm" tone="muted" className="break">
              Vocabulary recall is one component of language ability. Nothing here measures
              proficiency, and completing a level is not a CEFR certificate.
            </T>
          </Pane>

          <Pane className="col gap-8">
            <span className="eyebrow">Content and licensing</span>
            <T size="bodySm" tone="muted" className="break">
              The repository licence does not automatically grant redistribution rights for
              third-party vocabulary. Public distribution of the curriculum is blocked until that is
              reviewed — see docs/known-limitations.md.
            </T>
          </Pane>

          <Pane className="col gap-8">
            <span className="eyebrow">Privacy</span>
            <T size="bodySm" tone="muted" className="break">
              No analytics, no accounts, no network calls. Everything stays in this browser under the
              prototype's own storage key.
            </T>
          </Pane>
        </div>

        <div className="row gap-8 mt-20 wrap">
          <Button variant="secondary" size="sm" onClick={() => navigate('/gallery')}>
            Component gallery
          </Button>
          <Button variant="secondary" size="sm" onClick={() => navigate('/onboarding?step=1')}>
            Replay onboarding
          </Button>
        </div>
        <PageFooter />
      </div>
    </>
  );
}


