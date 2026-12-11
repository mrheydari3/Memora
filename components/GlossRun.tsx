/**
 * GlossRun — the only way Persian appears inside an English screen (plan §5.4).
 *
 * A Persian string is its own element, never templated into an English sentence
 * with English punctuation. The run is `lang="fa"` (web) /
 * `accessibilityLanguage` (native) through `AppText`, `dir="rtl"`,
 * `unicode-bidi: isolate`, letter-spacing 0, and a line box of at least
 * 1.6 × size — the Latin type scale's line boxes are tighter than Persian needs.
 *
 * Alignment stays `left` by default: in a bilingual card both scripts share one
 * left edge while the Persian glyphs still order right-to-left (the combination
 * `phase8.spec.ts:220` asserts).
 */
import type { TextStyle } from 'react-native';
import { AppText } from './AppText';
import { rem, typeScale, type TypeStepName } from '../theme/tokens';

export type GlossRunProps = {
  children: string;
  /** `title` for a headword, `body` for a gloss inside a sentence. */
  size?: Extract<TypeStepName, 'title' | 'body'>;
  align?: 'start' | 'center';
  testID?: string;
};

/** Persian needs a generous line box; 1.6 × the size is the floor, not a wish. */
export const GLOSS_LINE_RATIO = 1.6;

export function glossLineHeight(px: number): number {
  return Math.ceil(px * GLOSS_LINE_RATIO);
}

export function GlossRun({ children, size = 'body', align = 'start', testID = 'gloss-run' }: GlossRunProps) {
  const step = typeScale[size];
  const linePx = glossLineHeight(step.px);
  const web = typeof document !== 'undefined';

  // `unicode-bidi` is a web style; native gets the writing direction instead.
  const direction = (
    web ? { unicodeBidi: 'isolate' } : { writingDirection: 'rtl' }
  ) as unknown as Partial<TextStyle>;

  return (
    <AppText
      testID={testID}
      variant={size}
      language="fa"
      style={{
        textAlign: align === 'center' ? 'center' : 'left',
        letterSpacing: 0,
        lineHeight: (web ? rem(linePx) : linePx) as unknown as number,
        ...direction,
      }}
      {...(web ? ({ dir: 'rtl' } as Record<string, unknown>) : {})}
    >
      {children}
    </AppText>
  );
}
