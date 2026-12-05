/**
 * A small, hand-drawn stroke icon set.
 *
 * No emoji anywhere in navigation, and no icon font: every glyph is a single
 * 24-unit path drawn with the same 1.75 stroke, round caps and round joins, so
 * the set reads as one family at every size. Sizes come from the palette's
 * icon steps through the `--icon` custom property, never a bare number in a
 * screen.
 */

export type IconName =
  | 'home'
  | 'learn'
  | 'review'
  | 'practice'
  | 'profile'
  | 'search'
  | 'bookmark'
  | 'volume'
  | 'volume-off'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'check'
  | 'close'
  | 'flame'
  | 'clock'
  | 'chart'
  | 'trophy'
  | 'calendar'
  | 'sliders'
  | 'arrow-right'
  | 'arrow-up-right'
  | 'keyboard'
  | 'grid'
  | 'quote'
  | 'swap'
  | 'bolt'
  | 'sparkle'
  | 'alert'
  | 'download'
  | 'trash'
  | 'info'
  | 'flag'
  | 'shield'
  | 'target'
  | 'layers'
  | 'lock'
  | 'refresh'
  | 'pause'
  | 'play'
  | 'dots'
  | 'wifi-off'
  | 'sun'
  | 'book';

const PATHS: Record<IconName, { d: string; fill?: boolean }[]> = {
  home: [{ d: 'M3 10.6 12 3.4l9 7.2V20a1 1 0 0 1-1 1h-5.2v-6.4H9.2V21H4a1 1 0 0 1-1-1z' }],
  learn: [
    { d: 'M4 5.2A2.2 2.2 0 0 1 6.2 3H20v15.6H6.2A2.2 2.2 0 0 0 4 20.8z' },
    { d: 'M4 20.8A2.2 2.2 0 0 1 6.2 18.6H20V21H6.2' },
    { d: 'M8 7.4h8' },
  ],
  review: [
    { d: 'M20.4 12a8.4 8.4 0 1 1-2.5-6' },
    { d: 'M20.6 4.2v4.4h-4.4' },
    { d: 'M12 8v4.4l2.9 1.8' },
  ],
  practice: [
    { d: 'M12 3.2v2.4' },
    { d: 'M12 18.4v2.4' },
    { d: 'M3.2 12h2.4' },
    { d: 'M18.4 12h2.4' },
    { d: 'M12 16.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4Z' },
    { d: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z', fill: true },
  ],
  profile: [
    { d: 'M12 12.2a4.1 4.1 0 1 0 0-8.2 4.1 4.1 0 0 0 0 8.2Z' },
    { d: 'M4.6 20.4c.6-3.7 3.6-5.8 7.4-5.8s6.8 2.1 7.4 5.8' },
  ],
  search: [
    { d: 'M10.8 17.8a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z' },
    { d: 'M16.2 16.4 20.6 21' },
  ],
  bookmark: [{ d: 'M6.4 3.6h11.2v17.2L12 16.6l-5.6 4.2z' }],
  volume: [
    { d: 'M4 9.4h3.2L12 5.4v13.2L7.2 14.6H4z' },
    { d: 'M15.6 9a4.4 4.4 0 0 1 0 6' },
    { d: 'M18.2 6.6a7.8 7.8 0 0 1 0 10.8' },
  ],
  'volume-off': [
    { d: 'M4 9.4h3.2L12 5.4v13.2L7.2 14.6H4z' },
    { d: 'M16 9.6l4.4 4.8' },
    { d: 'M20.4 9.6 16 14.4' },
  ],
  'chevron-left': [{ d: 'M14.6 5.4 8 12l6.6 6.6' }],
  'chevron-right': [{ d: 'M9.4 5.4 16 12l-6.6 6.6' }],
  'chevron-down': [{ d: 'M5.4 9.4 12 16l6.6-6.6' }],
  check: [{ d: 'M4.8 12.6 9.6 17.4 19.2 6.6' }],
  close: [
    { d: 'M6 6l12 12' },
    { d: 'M18 6 6 18' },
  ],
  flame: [
    { d: 'M12 21c3.6 0 6.2-2.4 6.2-5.8 0-4.4-4.6-5.6-3.8-11.6-2.8 1-4.4 3.4-4.4 5.4 0 1.4.6 2.2 1.4 2.8-1.6.2-2.8 1.6-2.8 3.4' },
    { d: 'M9.6 15.4c0 2 1.1 3.4 2.4 3.4s2.4-1.4 2.4-3.4c0-1.6-1-2.4-2.4-3.8-1.4 1.4-2.4 2.2-2.4 3.8Z' },
  ],
  clock: [
    { d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z' },
    { d: 'M12 7.2V12l3.2 2' },
  ],
  chart: [
    { d: 'M4 20h16' },
    { d: 'M7 20v-6.4' },
    { d: 'M12 20V7.6' },
    { d: 'M17 20v-9.2' },
  ],
  trophy: [
    { d: 'M8 4h8v4.6a4 4 0 0 1-8 0z' },
    { d: 'M8 5.4H5.2v1.8A3.2 3.2 0 0 0 8.4 10.4' },
    { d: 'M16 5.4h2.8v1.8a3.2 3.2 0 0 1-3.2 3.2' },
    { d: 'M12 12.6V17' },
    { d: 'M8.6 20.4h6.8' },
    { d: 'M10 17h4l.6 3.4H9.4z' },
  ],
  calendar: [
    { d: 'M4.4 6.6h15.2v13.8H4.4z' },
    { d: 'M4.4 10.6h15.2' },
    { d: 'M8.4 3.6v4' },
    { d: 'M15.6 3.6v4' },
  ],
  sliders: [
    { d: 'M4 7.4h5.2' },
    { d: 'M14.4 7.4h5.6' },
    { d: 'M4 16.6h5.6' },
    { d: 'M14.8 16.6H20' },
    { d: 'M11.8 5.2v4.4' },
    { d: 'M12.2 14.4v4.4' },
  ],
  'arrow-right': [
    { d: 'M4.6 12h14.2' },
    { d: 'M13.4 6.4 19 12l-5.6 5.6' },
  ],
  'arrow-up-right': [
    { d: 'M7 17 17 7' },
    { d: 'M8.6 7H17v8.4' },
  ],
  keyboard: [
    { d: 'M3.4 7.6h17.2v9.4H3.4z' },
    { d: 'M6.6 11h.01M9.8 11h.01M13 11h.01M16.2 11h.01' },
    { d: 'M8 13.9h8' },
  ],
  grid: [
    { d: 'M4.4 4.4h6.2v6.2H4.4z' },
    { d: 'M13.4 4.4h6.2v6.2h-6.2z' },
    { d: 'M4.4 13.4h6.2v6.2H4.4z' },
    { d: 'M13.4 13.4h6.2v6.2h-6.2z' },
  ],
  quote: [
    { d: 'M9.4 6.4c-2.6.8-4 2.8-4 5.6v5.6h5.4v-5.4H7.2' },
    { d: 'M19 6.4c-2.6.8-4 2.8-4 5.6v5.6h5.4v-5.4h-3.6' },
  ],
  swap: [
    { d: 'M4.6 8.4h13' },
    { d: 'M14 4.8l3.8 3.6L14 12' },
    { d: 'M19.4 15.6h-13' },
    { d: 'M10 12l-3.8 3.6L10 19.2' },
  ],
  bolt: [{ d: 'M13.4 2.6 5.6 13.4h5l-1 8 8.2-11h-5.2z' }],
  sparkle: [
    { d: 'M12 3.6l1.9 5.1 5.1 1.9-5.1 1.9L12 17.6l-1.9-5.1L5 10.6l5.1-1.9z' },
    { d: 'M18.6 16.4l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z' },
  ],
  alert: [
    { d: 'M12 4.2 21 19.4H3z' },
    { d: 'M12 9.6v4.2' },
    { d: 'M12 16.6h.01' },
  ],
  download: [
    { d: 'M12 4v10.4' },
    { d: 'M7.6 10.6 12 15l4.4-4.4' },
    { d: 'M4.6 20h14.8' },
  ],
  trash: [
    { d: 'M4.6 7h14.8' },
    { d: 'M9.4 7V4.6h5.2V7' },
    { d: 'M6.6 7l.9 12.4h9l.9-12.4' },
  ],
  info: [
    { d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z' },
    { d: 'M12 11v5.4' },
    { d: 'M12 7.6h.01' },
  ],
  flag: [
    { d: 'M6 21V4.2' },
    { d: 'M6 4.6h11.4l-1.8 3.8 1.8 3.8H6' },
  ],
  shield: [
    { d: 'M12 3.2 19.4 6v6c0 4.4-3 7.4-7.4 8.8C7.6 19.4 4.6 16.4 4.6 12V6z' },
    { d: 'M9.2 12.2l2 2 3.6-3.8' },
  ],
  target: [
    { d: 'M12 20.6a8.6 8.6 0 1 0 0-17.2 8.6 8.6 0 0 0 0 17.2Z' },
    { d: 'M12 16.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4Z' },
    { d: 'M12 13.4a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8Z' },
  ],
  layers: [
    { d: 'M12 3.4 20.6 8 12 12.6 3.4 8z' },
    { d: 'M3.4 12 12 16.6 20.6 12' },
    { d: 'M3.4 16 12 20.6 20.6 16' },
  ],
  lock: [
    { d: 'M6.4 10.6h11.2v9.8H6.4z' },
    { d: 'M8.8 10.6V7.8a3.2 3.2 0 0 1 6.4 0v2.8' },
  ],
  refresh: [
    { d: 'M20.4 12a8.4 8.4 0 1 1-2.5-6' },
    { d: 'M20.6 4.2v4.4h-4.4' },
  ],
  pause: [
    { d: 'M9 5.4v13.2' },
    { d: 'M15 5.4v13.2' },
  ],
  play: [{ d: 'M8.6 5.2 18.4 12 8.6 18.8z' }],
  dots: [
    { d: 'M6.2 12h.01' },
    { d: 'M12 12h.01' },
    { d: 'M17.8 12h.01' },
  ],
  'wifi-off': [
    { d: 'M3.6 4.4 20.4 19.6' },
    { d: 'M5.4 9.4a13 13 0 0 1 3.4-1.8' },
    { d: 'M15.4 7.8a13 13 0 0 1 3.2 1.6' },
    { d: 'M8.6 13a8.4 8.4 0 0 1 6.6 1.2' },
    { d: 'M12 18.6h.01' },
  ],
  sun: [
    { d: 'M12 16.4a4.4 4.4 0 1 0 0-8.8 4.4 4.4 0 0 0 0 8.8Z' },
    { d: 'M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.8 1.8M16.8 16.8l1.8 1.8M18.6 5.4l-1.8 1.8M7.2 16.8l-1.8 1.8' },
  ],
  book: [
    { d: 'M4 5.2A2.2 2.2 0 0 1 6.2 3H20v15.6H6.2A2.2 2.2 0 0 0 4 20.8z' },
    { d: 'M4 20.8A2.2 2.2 0 0 1 6.2 18.6H20V21H6.2' },
  ],
};

export type IconProps = {
  name: IconName;
  /** Any CSS length; defaults to the `lg` icon token. */
  size?: string;
  className?: string;
  /** Accessible name. Omitted means decorative. */
  label?: string;
};

export function Icon({ name, size = 'var(--m-icon-lg)', className, label }: IconProps) {
  const paths = PATHS[name] ?? PATHS.info;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {paths.map((path, index) => (
        <path
          key={index}
          d={path.d}
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(path.fill ? { fill: 'currentColor', stroke: 'none' } : {})}
        />
      ))}
    </svg>
  );
}
