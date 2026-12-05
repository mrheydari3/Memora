/**
 * Application shell.
 *
 * Phone: a floating glass dock with the five primary destinations
 * (72px cells, the palette's tabBar.cell — five of them fit 360px exactly).
 * Tablet and desktop: a leading navigation rail that keeps the same order and
 * the same accent selection, per Material 3's compact/medium/expanded guidance
 * and the existing Nocturne Focus materials.
 *
 * Session screens opt out of all chrome (`noNav`), because a learning session
 * owns the viewport.
 */

import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { Button, Chip, Sheet, T, Toggle } from './core';
import { Link, navigate, useRoute } from '../lib/router';
import { overview } from '../lib/stats';
import { SCENARIOS } from '../lib/scenarios';
import { STORAGE_KEY, storageSummary, useApp } from '../lib/store';
import type { ScenarioId } from '../lib/scenarios';

export type NavItem = {
  id: string;
  label: string;
  icon: IconName;
  path: string;
};

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: 'home', path: '/home' },
  { id: 'learn', label: 'Learn', icon: 'learn', path: '/learn' },
  { id: 'review', label: 'Review', icon: 'review', path: '/review' },
  { id: 'practice', label: 'Practice', icon: 'practice', path: '/practice' },
  { id: 'profile', label: 'Profile', icon: 'profile', path: '/profile' },
];

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <Link to="/home" className="row gap-10" style={{ color: 'inherit' }}>
      <img src="./brand/logo-color-128.png" alt="" className="appbar__mark" width={32} height={32} />
      {compact ? null : (
        <span className="col" style={{ gap: 0, minWidth: 0 }}>
          <span className="t-body-lg strong" style={{ letterSpacing: '-0.02em' }}>
            Memora
          </span>
          <span className="appbar__sub">English · Persian</span>
        </span>
      )}
    </Link>
  );
}

export function AppBar({
  title,
  subtitle,
  back,
  backLabel = 'Back',
  actions,
  brand,
}: {
  title?: string;
  subtitle?: string;
  back?: boolean;
  backLabel?: string;
  actions?: ReactNode;
  brand?: boolean;
}) {
  const [tools, setTools] = useState(false);
  return (
    <header className="appbar">
      {back ? (
        <button
          type="button"
          className="iconbtn"
          aria-label={backLabel}
          onClick={() => {
            if (window.history.length > 1) window.history.back();
            else navigate('/home');
          }}
        >
          <Icon name="chevron-left" size="var(--m-icon-xl)" />
        </button>
      ) : null}
      {brand ? (
        <div className="appbar__brand">
          <Brand />
        </div>
      ) : null}
      {title ? (
        <div className="col" style={{ minWidth: 0 }}>
          <h1 className="appbar__title">{title}</h1>
          {subtitle ? <span className="appbar__sub">{subtitle}</span> : null}
        </div>
      ) : null}
      <div className="appbar__actions">
        {actions}
        <button
          type="button"
          className="iconbtn"
          aria-label="Prototype tools"
          title="Prototype tools"
          onClick={() => setTools(true)}
        >
          <Icon name="dots" size="var(--m-icon-xl)" />
        </button>
      </div>
      <PrototypeSheet open={tools} onClose={() => setTools(false)} />
    </header>
  );
}

function useDueBadge(): number {
  const { state } = useApp();
  return useMemo(() => overview(state).due, [state]);
}

export function Dock() {
  const route = useRoute();
  const due = useDueBadge();
  return (
    <nav className="dock" aria-label="Primary">
      {NAV_ITEMS.map((item) => {
        const active = route.path === item.path || route.path.startsWith(`${item.path}/`);
        return (
          <Link
            key={item.id}
            to={item.path}
            className={`dock__item ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <Icon name={item.icon} size="var(--m-icon-xl)" />
            <span className="dock__label">{item.label}</span>
            {item.id === 'review' && due > 0 ? (
              <span className="dock__badge" aria-label={`${due} due`}>
                {due > 99 ? '99' : due}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function Rail() {
  const route = useRoute();
  const { state } = useApp();
  const due = useDueBadge();
  const view = useMemo(() => overview(state), [state]);
  const [tools, setTools] = useState(false);

  return (
    <nav className="rail-nav" aria-label="Primary">
      <div className="rail__brand">
        <Brand />
      </div>
      {NAV_ITEMS.map((item) => {
        const active = route.path === item.path || route.path.startsWith(`${item.path}/`);
        return (
          <Link
            key={item.id}
            to={item.path}
            className={`rail__item ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <Icon name={item.icon} size="var(--m-icon-lg)" />
            <span>{item.label}</span>
            {item.id === 'review' && due > 0 ? <span className="rail__count">{due}</span> : null}
            {item.id === 'learn' && view.goalRemaining > 0 ? (
              <span className="rail__count">+{view.goalRemaining}</span>
            ) : null}
          </Link>
        );
      })}

      <div className="rail__foot">
        <div className="row gap-8" style={{ paddingInline: 8 }}>
          <Icon name="flame" size="var(--m-icon-md)" />
          <span className="t-body-sm muted">
            {view.streak} day{view.streak === 1 ? '' : 's'} streak
          </span>
        </div>
        <button type="button" className="rail__item" onClick={() => setTools(true)}>
          <Icon name="sliders" size="var(--m-icon-lg)" />
          <span>Prototype tools</span>
        </button>
        <Link to="/gallery" className="rail__item">
          <Icon name="grid" size="var(--m-icon-lg)" />
          <span>Component gallery</span>
        </Link>
      </div>
      <PrototypeSheet open={tools} onClose={() => setTools(false)} />
    </nav>
  );
}

/**
 * Prototype tools: switch demo scenarios, reset state, and verify the storage
 * namespace. This is a development affordance, deliberately not part of the
 * product's information architecture.
 */
export function PrototypeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, actions } = useApp();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Prototype tools"
      footer={
        <>
          <Button
            variant="secondary"
            block
            onClick={() => {
              actions.reset();
              setMessage('Prototype reset');
              onClose();
              navigate('/onboarding');
            }}
          >
            Reset prototype data
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              onClose();
              navigate('/gallery');
            }}
          >
            Gallery
          </Button>
        </>
      }
    >
      <T size="bodySm" tone="muted" className="break">
        Simulated learning data only. The prototype keeps its own record under{' '}
        <code>{STORAGE_KEY}</code>; production AsyncStorage keys and service-worker caches are never
        read or written.
      </T>

      <div className="col gap-6 mt-16">
        <span className="eyebrow">Demo scenario</span>
        {SCENARIOS.map((scenario) => (
          <button
            key={scenario.id}
            type="button"
            className="listrow"
            aria-pressed={state.scenario === scenario.id}
            onClick={() => {
              actions.setScenario(scenario.id as ScenarioId);
              setMessage(`Scenario: ${scenario.label}`);
              onClose();
              navigate('/home');
            }}
          >
            <span className="listrow__tile">
              <Icon name={state.scenario === scenario.id ? 'check' : 'sparkle'} size="var(--m-icon-lg)" />
            </span>
            <span className="listrow__body col gap-2">
              <span className="t-body strong">{scenario.label}</span>
              <span className="t-body-sm muted break">{scenario.blurb}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="mt-16">
        <Toggle
          label="Simulate offline"
          description="Shows the offline home state and cached-learning messaging."
          checked={state.simulatedOffline}
          onChange={(value) => actions.setOffline(value)}
        />
      </div>

      <div className="inset mt-16 col gap-4">
        <div className="row between">
          <T size="bodySm" tone="muted">
            Scenario
          </T>
          <T size="bodySm" className="tabnum">
            {state.scenario}
          </T>
        </div>
        <div className="row between">
          <T size="bodySm" tone="muted">
            Recorded
          </T>
          <T size="bodySm">{storageSummary(state)}</T>
        </div>
        <div className="row between">
          <T size="bodySm" tone="muted">
            Words in fixture
          </T>
          <T size="bodySm" className="tabnum">
            {Object.keys(state.memory).length} records
          </T>
        </div>
      </div>

      <div className="row gap-8 mt-16 wrap">
        <Chip onClick={() => navigate('/gallery')}>Component gallery</Chip>
        <Chip onClick={() => navigate('/settings/backup')}>Backup</Chip>
      </div>

      <div aria-live="polite" className="sr-only">
        {message}
      </div>
    </Sheet>
  );
}

export function PageFooter() {
  return (
    <p className="footer-note">
      Memora 4.0 Stage One prototype · simulated data · not a CEFR assessment
    </p>
  );
}
