/**
 * Component gallery (prototype-only).
 *
 * Every primitive and its states in one place, so a reviewer can judge the
 * design system without clicking through 30 screens. Swatches read the same
 * generated custom properties the app uses — nothing here re-declares a colour.
 */

import { useState } from 'react';
import { AppBar, PageFooter } from '../ui/shell';
import {
  Button,
  Chip,
  EmptyState,
  Fa,
  IconButton,
  Meter,
  Pane,
  Pill,
  ProgressRail,
  ProgressRing,
  SearchField,
  SectionHeading,
  Segmented,
  Sheet,
  Skeleton,
  Stat,
  T,
  Toast,
  Toggle,
  useToast,
} from '../ui/core';
import { BarChart, Donut, ForecastChart } from '../ui/charts';
import { Icon } from '../ui/Icon';
import { FeedbackStrip, OptionButton, RatingKeys, WordHead } from '../ui/word';
import { ALL_WORDS, LEVELS } from '../lib/curriculum';
import { emptyMemory } from '../lib/memory';
import { useApp } from '../lib/store';
import type { Rating } from '../lib/types';

const COLOR_TOKENS = [
  'background',
  'surface',
  'surface-container',
  'surface-bright',
  'on-surface',
  'on-surface-variant',
  'outline',
  'outline-soft',
  'primary',
  'primary-container',
  'secondary',
  'success',
  'warning',
  'error',
  'info',
  'selection-surface',
];

export function GalleryScreen() {
  const { state } = useApp();
  const [sheet, setSheet] = useState(false);
  const [toast, showToast] = useToast();
  const [query, setQuery] = useState('');
  const [toggle, setToggle] = useState(true);
  const [segment, setSegment] = useState<'a' | 'b' | 'c'>('a');
  const [rating, setRating] = useState<Rating | null>(null);
  const word = ALL_WORDS[0];
  const level = LEVELS[0];

  return (
    <>
      <AppBar title="Component gallery" subtitle="Nocturne Focus · prototype-only" back />
      <div className="page page--stack">
        <T size="bodySm" tone="muted" className="break">
          Every component below inherits the palette from theme/palette.js through the generated
          custom properties. There is no local colour value in this prototype.
        </T>

        <div className="mt-24">
          <SectionHeading label="Colour roles" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
            {COLOR_TOKENS.map((token) => (
              <div key={token} className="col gap-4">
                <div
                  style={{
                    height: 48,
                    borderRadius: 12,
                    background: `var(--m-color-${token})`,
                    border: '1px solid var(--m-rim-soft)',
                  }}
                />
                <span className="t-caption tertiary break">{token}</span>
              </div>
            ))}
          </div>
          <div className="row gap-6 wrap mt-12">
            {(['subtle', 'inset', 'tile', 'control', 'track'] as const).map((fill) => (
              <div key={fill} className="col gap-4" style={{ width: 72 }}>
                <div style={{ height: 32, borderRadius: 8, background: `var(--m-fill-${fill})` }} />
                <span className="t-caption tertiary">{fill}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Type scale" />
          <div className="col gap-6">
            <T size="hero">Hero 40 / 44</T>
            <T size="display">Display 34 / 40</T>
            <T size="title">Title 26 / 32</T>
            <T size="headline">Headline 20 / 27</T>
            <T size="bodyLg">Body large 17 / 25</T>
            <T size="body">Body 15 / 22</T>
            <T size="bodySm" tone="muted">
              Body small 13 / 20
            </T>
            <T size="label" className="eyebrow">
              Label 12 / 16
            </T>
            <T size="caption" tone="tertiary">
              Caption 12 / 17
            </T>
            <Fa className="t-body-lg">واژگان با تکرار فاصله‌دار در حافظه می‌مانند.</Fa>
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Surfaces" />
          <div className="col gap-8">
            <Pane tone="scene" className="col gap-2">
              <T size="body" className="strong">
                Scene
              </T>
              <T size="caption" tone="tertiary">
                One per screen. Card face with a single lit rim.
              </T>
            </Pane>
            <Pane className="col gap-2">
              <T size="body" className="strong">
                Pane
              </T>
              <T size="caption" tone="tertiary">
                Rows, cards, groups.
              </T>
            </Pane>
            <Pane tone="inset" className="col gap-2">
              <T size="body" className="strong">
                Inset
              </T>
              <T size="caption" tone="tertiary">
                Content nested inside a pane.
              </T>
            </Pane>
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Buttons" />
          <div className="col gap-8">
            <Button block>Primary action</Button>
            <Button block variant="secondary">
              Secondary action
            </Button>
            <div className="row gap-8 wrap">
              <Button size="sm">Small</Button>
              <Button size="sm" variant="secondary">
                Small secondary
              </Button>
              <Button size="sm" variant="quiet">
                Quiet
              </Button>
              <Button size="sm" variant="danger">
                Destructive
              </Button>
            </div>
            <Button block disabled>
              Disabled
            </Button>
            <div className="row gap-4">
              <IconButton icon="volume" label="Play pronunciation" />
              <IconButton icon="bookmark" label="Save word" active />
              <IconButton icon="sliders" label="Settings" filled />
              <IconButton icon="volume-off" label="Audio unavailable" disabled />
            </div>
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Chips, pills, badges" />
          <div className="row gap-6 wrap">
            <Chip active>Active chip</Chip>
            <Chip>Filter chip</Chip>
            <Pill>Neutral</Pill>
            <Pill tone="accent">Accent</Pill>
            <Pill tone="success">Mastered</Pill>
            <Pill tone="warning">Learning</Pill>
            <Pill tone="danger">Relearning</Pill>
            <Pill tone="locked">Locked</Pill>
            {LEVELS.map((entry) => (
              <span
                key={entry.code}
                className="level-badge"
                style={{ ['--level-tone' as string]: `var(--m-color-${entry.tone})` }}
              >
                {entry.code}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Inputs" />
          <div className="col gap-12">
            <SearchField value={query} onChange={setQuery} label="Search sample" placeholder="Search…" />
            <div className="field field--lg">
              <label htmlFor="gallery-input" className="sr-only">
                Sample text field
              </label>
              <input id="gallery-input" placeholder="Typed answer" />
            </div>
            <Toggle label="Toggle, on" checked={toggle} onChange={setToggle} />
            <Toggle label="Toggle, off" checked={false} onChange={() => undefined} />
            <Segmented
              label="Segmented control"
              value={segment}
              onChange={setSegment}
              options={[
                { value: 'a', label: 'All' },
                { value: 'b', label: 'Due' },
                { value: 'c', label: 'Mastered' },
              ]}
            />
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Progress" />
          <div className="col gap-14">
            <ProgressRail
              label="Memory split"
              segments={[
                { value: 42, color: 'var(--m-state-review)', label: 'Review' },
                { value: 12, color: 'var(--m-state-learning)', label: 'Learning' },
                { value: 30, color: 'var(--m-color-outline-soft)', label: 'New' },
              ]}
            />
            <Meter value={0.62} label="Meter at 62%" />
            <div className="row gap-16 wrap">
              <ProgressRing value={0.78} label="Ring at 78%">
                <span className="t-body-sm strong">78%</span>
              </ProgressRing>
              <ProgressRing value={1} label="Ring at 100%" size={84} stroke={7}>
                <Icon name="check" size="var(--m-icon-lg)" />
              </ProgressRing>
            </div>
            <div className="stat-strip">
              <Stat value="128" label="Introduced" />
              <Stat value="42" label="Learning" />
              <Stat value="86" label="Mastered" />
            </div>
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Exercise states" />
          <div className="col gap-8">
            <OptionButton text="Meaning one" index={0} state="idle" />
            <OptionButton text="Correct answer" index={1} state="correct" />
            <OptionButton text="Your wrong answer" index={2} state="wrong" />
            <OptionButton text="Faded option" index={3} state="dim" />
            <div className="row gap-8">
              <OutputCard label="RTL option" fa="واژه" />
              <OutputCard label="LTR option" en="word" />
            </div>
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Feedback" />
          <div className="col gap-8">
            <FeedbackStrip correct title="Correct" persian="خانه — house" detail="Reviewed in 3 days." />
            <FeedbackStrip
              correct={false}
              title="Not quite"
              persian="کتاب — book"
              detail="Answer: book"
            />
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Rating keys" />
          <Pane className="col gap-8">
            <RatingKeys memory={emptyMemory()} onRate={(value) => setRating(value)} />
            <T size="caption" tone="tertiary">
              {rating ? `Last rating: ${rating}` : 'Interval previews come from FSRS-6.'}
            </T>
          </Pane>
        </div>

        {word ? (
          <div className="mt-24">
            <SectionHeading label="Word card" />
            <div className="col gap-12">
              <div className="wordcard col gap-12">
                <WordHead
                  word={word}
                  prefs={state.prefs}
                  saved={false}
                  onBookmark={() => undefined}
                  level={level.code}
                />
                <Fa className="wordcard__meaning">{word.fa}</Fa>
                {word.example ? <T size="bodySm" tone="muted">{`“${word.example}”`}</T> : null}
              </div>
              <Pane className="col gap-6">
                <T size="caption" tone="tertiary">
                  Answer-hidden state
                </T>
                <div style={{ height: 10, width: '68%', borderRadius: 999, background: 'var(--m-fill-tile)' }} />
                <div style={{ height: 10, width: '42%', borderRadius: 999, background: 'var(--m-fill-tile)' }} />
              </Pane>
            </div>
          </div>
        ) : null}

        <div className="mt-24">
          <SectionHeading label="Charts" />
          <div className="col gap-14">
            <BarChart
              label="Sample activity"
              data={['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, index) => ({
                key: label + index,
                label,
                count: [4, 9, 0, 12, 6, 3, 8][index],
              }))}
            />
            <ForecastChart
              data={[0, 1, 2, 3, 4, 5, 6].map((index) => ({
                key: String(index),
                label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index],
                count: [12, 4, 0, 9, 3, 0, 6][index],
                date: new Date(),
              }))}
            />
            <Donut
              size={124}
              label="Sample donut"
              segments={[
                { label: 'Review', value: 42, color: 'var(--m-state-review)' },
                { label: 'Learning', value: 18, color: 'var(--m-state-learning)' },
              ]}
              center={{ value: '60', caption: 'words' }}
            />
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Empty, loading, toast, sheet" />
          <div className="col gap-12">
            <EmptyState
              icon="bookmark"
              title="Nothing saved yet"
              description="Bookmark a word from the dictionary and it will appear here."
              action={<Button size="sm" variant="secondary">Open dictionary</Button>}
            />
            <Pane className="col gap-8">
              <Skeleton height={14} width="60%" />
              <Skeleton height={14} width="84%" />
              <Skeleton height={14} width="40%" />
            </Pane>
            <div className="row gap-8 wrap">
              <Button variant="secondary" size="sm" onClick={() => showToast('A quiet confirmation')}>
                Show toast
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setSheet(true)}>
                Open sheet
              </Button>
            </div>
          </div>
        </div>

        <div className="mt-24">
          <SectionHeading label="Dictionary row states" />
          <div className="col gap-2">
            {['idle', 'due', 'mastered'].map((stateName, index) => {
              const sample = ALL_WORDS[index + 3];
              if (!sample) return null;
              return (
                <div className="listrow" key={stateName}>
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">{sample.en}</span>
                    <Fa className="t-body-sm muted">{sample.fa}</Fa>
                  </span>
                  {stateName === 'due' ? (
                    <Pill tone="accent">Due</Pill>
                  ) : stateName === 'mastered' ? (
                    <Pill tone="success">Mastered</Pill>
                  ) : (
                    <Pill tone="locked">New</Pill>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <Sheet open={sheet} onClose={() => setSheet(false)} title="Sheet component" footer={<Button block onClick={() => setSheet(false)}>Close</Button>}>
          <T size="body" tone="muted" className="break">
            Bottom sheets are used for mode instructions, session exit and prototype tools. On a
            phone they rise from the bottom edge; on a desktop they stay a centred panel.
          </T>
        </Sheet>
        <Toast message={toast} />
        <PageFooter />
      </div>
    </>
  );
}

function OutputCard({ label, fa, en }: { label: string; fa?: string; en?: string }) {
  return (
    <div className="pane col gap-4" style={{ flex: 1 }}>
      <span className="t-caption tertiary">{label}</span>
      {fa ? <Fa className="t-body-lg">{fa}</Fa> : <span className="t-body-lg">{en}</span>}
    </div>
  );
}


