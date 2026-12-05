/**
 * Core primitives.
 *
 * One text component, one surface, one button set, one row. Screens compose
 * these instead of inventing a card or a label, which is what keeps the
 * prototype's hierarchy consistent with Nocturne Focus rather than drifting
 * screen by screen.
 */

import { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

// ---- Text -------------------------------------------------------------------

type Tone = 'default' | 'muted' | 'tertiary' | 'accent' | 'success' | 'warning' | 'danger';
type Size = 'hero' | 'display' | 'title' | 'headline' | 'bodyLg' | 'body' | 'bodySm' | 'label' | 'caption';

const TONE_CLASS: Record<Tone, string> = {
  default: '',
  muted: 'muted',
  tertiary: 'tertiary',
  accent: 'accent',
  success: 'accent',
  warning: 'accent',
  danger: 'accent',
};

const SIZE_CLASS: Record<Size, string> = {
  hero: 't-hero',
  display: 't-display',
  title: 't-title',
  headline: 't-headline',
  bodyLg: 't-body-lg',
  body: 't-body',
  bodySm: 't-body-sm',
  label: 't-label',
  caption: 't-caption',
};

const TONE_STYLE: Record<Tone, CSSProperties> = {
  default: {},
  muted: {},
  tertiary: {},
  accent: { color: 'var(--m-color-primary)' },
  success: { color: 'var(--m-color-success)' },
  warning: { color: 'var(--m-color-warning)' },
  danger: { color: 'var(--m-color-error)' },
};

export function T({
  as: Tag = 'p',
  size = 'body',
  tone = 'default',
  className = '',
  children,
  style,
  id,
  lang,
  dir,
}: {
  as?: 'p' | 'span' | 'div' | 'h1' | 'h2' | 'h3' | 'h4' | 'strong';
  size?: Size;
  tone?: Tone;
  className?: string;
  children: ReactNode;
  style?: CSSProperties;
  id?: string;
  lang?: string;
  dir?: 'ltr' | 'rtl';
}) {
  const toneClass = tone === 'default' ? '' : tone === 'success' || tone === 'warning' || tone === 'danger' ? '' : TONE_CLASS[tone];
  return (
    <Tag
      id={id}
      lang={lang}
      dir={dir}
      className={`${SIZE_CLASS[size]} ${toneClass} ${className}`}
      style={{ ...TONE_STYLE[tone], ...style }}
    >
      {children}
    </Tag>
  );
}

/** Persian educational text: RTL, isolated, Vazirmatn. */
export function Fa({
  children,
  className = '',
  inline = false,
  size,
}: {
  children: ReactNode;
  className?: string;
  inline?: boolean;
  size?: string;
}) {
  return (
    <span
      className={`${inline ? 'fa-inline' : 'fa'} ${className}`}
      lang="fa"
      dir="rtl"
      style={size ? { fontSize: size } : undefined}
    >
      {children}
    </span>
  );
}

// ---- Surfaces ---------------------------------------------------------------

export function Pane({
  tone = 'pane',
  className = '',
  children,
  style,
  as: Tag = 'section',
  labelledBy,
}: {
  tone?: 'pane' | 'scene' | 'inset' | 'subtle' | 'card';
  className?: string;
  children: ReactNode;
  style?: CSSProperties;
  as?: 'div' | 'section' | 'article' | 'li';
  labelledBy?: string;
}) {
  const cls =
    tone === 'scene'
      ? 'scene'
      : tone === 'inset'
        ? 'inset'
        : tone === 'subtle'
          ? 'subtle-pane'
          : tone === 'card'
            ? 'card'
            : 'pane';
  return (
    <Tag className={`${cls} ${className}`} style={style} aria-labelledby={labelledBy}>
      {children}
    </Tag>
  );
}

export function SectionHeading({
  label,
  action,
  id,
}: {
  label: string;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div className="row between gap-12" style={{ margin: '4px 0 10px' }}>
      <h2 id={id} className="eyebrow">
        {label}
      </h2>
      {action}
    </div>
  );
}

// ---- Buttons ----------------------------------------------------------------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  size?: 'md' | 'sm';
  icon?: IconName;
  iconAfter?: IconName;
  block?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon, iconAfter, block, className = '', children, ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`btn btn-${variant} ${size === 'sm' ? 'btn-sm' : ''} ${block ? 'btn-block' : ''} ${className}`}
      {...rest}
    >
      {icon ? <Icon name={icon} size="var(--m-icon-lg)" /> : null}
      {children}
      {iconAfter ? <Icon name={iconAfter} size="var(--m-icon-md)" /> : null}
    </button>
  );
});

export function IconButton({
  icon,
  label,
  active,
  filled,
  onClick,
  disabled,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  filled?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`iconbtn ${filled ? 'iconbtn--filled' : ''}`}
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} size="var(--m-icon-xl)" />
    </button>
  );
}

// ---- Chips ------------------------------------------------------------------

export function Chip({
  children,
  active,
  onClick,
  static: isStatic,
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  static?: boolean;
}) {
  if (isStatic) {
    return <span className={`chip chip--static ${active ? 'chip--active' : ''}`}>{children}</span>;
  }
  return (
    <button type="button" className={`chip ${active ? 'chip--active' : ''}`} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

export function Pill({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'warning' | 'danger' | 'success' | 'locked';
}) {
  return <span className={`pill ${tone === 'neutral' ? '' : `pill--${tone}`}`}>{children}</span>;
}

// ---- Form controls ----------------------------------------------------------

export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  autoFocus,
  trailing,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  autoFocus?: boolean;
  trailing?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="field field--lg">
      <span className="field__icon" aria-hidden="true">
        <Icon name="search" size="var(--m-icon-lg)" />
      </span>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      {trailing}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}) {
  const id = useId();
  return (
    <div className="row between gap-16" style={{ minHeight: 48 }}>
      <div className="col gap-2 grow">
        <label htmlFor={id} className="t-body strong" style={{ cursor: 'pointer' }}>
          {label}
        </label>
        {description ? (
          <span className="t-body-sm muted break" id={`${id}-desc`}>
            {description}
          </span>
        ) : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-desc` : undefined}
        aria-label={label}
        className="toggle"
        onClick={() => onChange(!checked)}
      >
        <span className="toggle__track">
          <span className="toggle__knob" />
        </span>
      </button>
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="segmented__item"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// ---- Progress ---------------------------------------------------------------

export function ProgressRail({
  segments,
  label,
  height = 6,
}: {
  segments: { value: number; color: string; label: string }[];
  label: string;
  height?: number;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  return (
    <div className="rail" role="img" aria-label={label} style={{ height }}>
      {total === 0 ? null : (
        <>
          {segments.map((segment) =>
            segment.value > 0 ? (
              <span
                key={segment.label}
                className="rail__seg"
                style={{ width: `${(segment.value / total) * 100}%`, background: segment.color }}
                title={`${segment.label}: ${segment.value}`}
              />
            ) : null
          )}
        </>
      )}
    </div>
  );
}

export function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div className="meter" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="meter__fill" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function ProgressRing({
  value,
  size = 64,
  stroke = 5,
  label,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label: string;
  children?: ReactNode;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(1, value)));
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: '0 0 auto' }} role="img" aria-label={label}>
      <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} />
        <circle
          className="ring__fill"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function Stat({ value, label, tone }: { value: ReactNode; label: string; tone?: CSSProperties }) {
  return (
    <div className="stat">
      <span className="stat__value tabnum" style={tone}>
        {value}
      </span>
      <span className="stat__label">{label}</span>
    </div>
  );
}

export function KeyValue({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="kv">
      <div className="col" style={{ minWidth: 0 }}>
        <span className="t-body">{label}</span>
        {hint ? <span className="t-caption tertiary">{hint}</span> : null}
      </div>
      <span className="kv__value t-body">{value}</span>
    </div>
  );
}

// ---- Empty / skeleton -------------------------------------------------------

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: IconName;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty__icon" aria-hidden="true">
        <Icon name={icon} size="var(--m-icon-xl)" />
      </span>
      <T size="headline" as="h3" className="text-center">
        {title}
      </T>
      <T size="bodySm" tone="muted" className="text-center break" style={{ maxWidth: 340 }}>
        {description}
      </T>
      {action ? <div className="mt-8">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ height = 16, width = '100%', radius = 8 }: { height?: number; width?: number | string; radius?: number }) {
  return (
    <div
      aria-hidden="true"
      style={{
        height,
        width,
        borderRadius: radius,
        background: 'var(--m-fill-tile)',
        animation: 'pulse 1.6s ease-in-out infinite',
      }}
    />
  );
}

// ---- Sheet ------------------------------------------------------------------

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  center,
  describedBy,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  center?: boolean;
  describedBy?: string;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key !== 'Tab' || !ref.current) return;
      const focusable = ref.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const timer = window.setTimeout(() => {
      const target = ref.current?.querySelector<HTMLElement>('[data-autofocus]') ??
        ref.current?.querySelector<HTMLElement>('button, [href], input');
      target?.focus();
    }, 30);
    // The dialog is portalled outside #root, so the app behind it must be made
    // inert: otherwise a screen reader can still reach the covered page.
    const appRoot = document.getElementById('root');
    appRoot?.setAttribute('inert', '');
    return () => {
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
      appRoot?.removeAttribute('inert');
    };
  }, [open, onClose]);

  if (!open) return null;
  // Rendered into <body>: an ancestor with backdrop-filter (the app bar) would
  // otherwise become the containing block for this fixed overlay and clip it.
  return createPortal(
    <div
      className={`scrim ${center ? 'scrim--center' : ''}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={`sheet ${center ? 'sheet--center' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={describedBy}
      >
        {center ? null : <div className="sheet__handle" aria-hidden="true" />}
        {title ? (
          <div className="sheet__header">
            <h2 id={titleId} className="sheet__title">
              {title}
            </h2>
            <button type="button" className="iconbtn" aria-label="Close" onClick={onClose} style={{ marginLeft: 'auto' }}>
              <Icon name="close" />
            </button>
          </div>
        ) : null}
        <div className="sheet__body">{children}</div>
        {footer ? <div className="sheet__footer">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      <Icon name="check" size="var(--m-icon-md)" />
      <span>{message}</span>
    </div>
  );
}

export function useToast(timeout = 2200): [string | null, (message: string) => void] {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const show = (next: string) => {
    setMessage(next);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), timeout);
  };
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);
  return [message, show];
}
