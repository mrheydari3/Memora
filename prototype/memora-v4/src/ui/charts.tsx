/**
 * Chart primitives.
 *
 * Every chart is a labelled image with a text summary, so the numbers survive a
 * screen reader and a monochrome display. Nothing here animates on mount that
 * could obscure the data, and no chart is the only place a number appears.
 */

import type { ReactNode } from 'react';
import { T } from './core';

export function DataNote({ children }: { children: ReactNode }) {
  return (
    <T size="caption" tone="tertiary" className="mt-8 break">
      {children}
    </T>
  );
}

type BarDatum = { key: string; label: string; count: number };

/** Seven-day activity bars. */
export function BarChart({
  data,
  label,
  height = 92,
}: {
  data: BarDatum[];
  label: string;
  height?: number;
}) {
  const max = Math.max(1, ...data.map((datum) => datum.count));
  const summary = `${label}: ${data.map((datum) => `${datum.label} ${datum.count}`).join(', ')}`;
  return (
    <div className="col gap-6">
      <div className="bars" style={{ height }} role="img" aria-label={summary}>
        {data.map((datum) => (
          <div key={datum.key} className="bars__col" aria-hidden="true">
            <span className={`bars__value${datum.count === 0 ? ' is-empty' : ''}`}>{datum.count}</span>
            <div
              className={`bars__bar${datum.count > 0 ? ' is-filled' : ''}`}
              style={{ height: `${Math.max(4, Math.round((datum.count / max) * (height - 34)))}px` }}
            />
            <span className="bars__label">{datum.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

type ForecastDatum = { key: string; label: string; count: number; date?: Date };

/** Due-date forecast for the next seven days: line with a soft area fill. */
export function ForecastChart({ data }: { data: ForecastDatum[] }) {
  const width = 560;
  const height = 148;
  const padX = 26;
  const padY = 22;
  const max = Math.max(1, ...data.map((datum) => datum.count));
  const stepX = data.length > 1 ? (width - padX * 2) / (data.length - 1) : 0;
  const x = (index: number) => padX + index * stepX;
  const y = (count: number) => height - padY - (count / max) * (height - padY * 2);
  const points = data.map((datum, index) => `${x(index)},${y(datum.count)}`).join(' ');
  const area = `${padX},${height - padY} ${points} ${x(data.length - 1)},${height - padY}`;
  const total = data.reduce((sum, datum) => sum + datum.count, 0);
  const summary = `Due forecast, next ${data.length} days: ${data
    .map((datum) => `${datum.label} ${datum.count}`)
    .join(', ')}. ${total} words scheduled in total.`;

  return (
    <div className="forecast" role="img" aria-label={summary}>
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        preserveAspectRatio="none"
      >
        <polygon points={area} fill="var(--m-fill-subtle)" />
        <polyline
          points={points}
          fill="none"
          stroke="var(--m-color-primary)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {data.map((datum, index) => (
          <circle
            key={datum.key}
            cx={x(index)}
            cy={y(datum.count)}
            r={2.8}
            fill="var(--m-color-primary)"
          />
        ))}
      </svg>
      {/* Counts live in HTML, not in the scaled SVG, so they stay legible at 390px. */}
      <div className="forecast__labels" aria-hidden="true">
        {data.map((datum) => (
          <span key={datum.key} className="forecast__label">
            <b className={datum.count === 0 ? 'is-empty' : undefined}>{datum.count}</b>
            <em>{datum.label}</em>
          </span>
        ))}
      </div>
    </div>
  );
}

type Segment = { label: string; value: number; color: string };

/** Proportion ring with a centre value. */
export function Donut({
  segments,
  label,
  size = 124,
  center,
}: {
  segments: Segment[];
  label: string;
  size?: number;
  center?: { value: string; caption: string };
}) {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const summary = `${label}: ${segments.map((segment) => `${segment.label} ${segment.value}`).join(', ')}`;

  let offset = 0;
  return (
    <div className="col gap-8 center" role="img" aria-label={summary}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--m-fill-track)" strokeWidth="11" />
        {total > 0
          ? segments.map((segment) => {
              const length = (Math.max(0, segment.value) / total) * circumference;
              const dash = `${Math.max(0, length - 2)} ${circumference - Math.max(0, length - 2)}`;
              const element = (
                <circle
                  key={segment.label}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 50 50)"
                />
              );
              offset += length;
              return element;
            })
          : null}
        {center ? (
          <>
            <text
              x="50"
              y="49"
              textAnchor="middle"
              fontSize="19"
              fontWeight="600"
              fill="var(--m-color-on-surface)"
            >
              {center.value}
            </text>
            <text x="50" y="63" textAnchor="middle" fontSize="8.5" fill="var(--m-color-outline)">
              {center.caption}
            </text>
          </>
        ) : null}
      </svg>
      <div className="legend">
        {segments.map((segment) => (
          <span key={segment.label} className="legend__item">
            <span className="legend__dot" style={{ background: segment.color }} aria-hidden="true" />
            {segment.label} · {segment.value}
          </span>
        ))}
      </div>
    </div>
  );
}
