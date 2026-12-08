/**
 * One English example sentence with its headword highlighted.
 *
 * The coloured run is never guessed here: it arrives as a validated span from
 * `services/engines/grammar.ts` (stored per entry by the offline enrichment),
 * and the colour is looked up in the shared `grammarColors` namespace. The
 * component cannot draw a highlight for a word it was not given, which is what
 * keeps an unrelated word that merely contains the letters from lighting up.
 */
import { useMemo } from 'react';
import { AppText } from '../AppText';
import { grammarColors } from '../../theme/tokens';
import { highlightSegments, type GrammarSpan } from '../../services/engines/grammar';
import type { TextVariant } from '../AppText';

export function GrammarText({
  text,
  span,
  variant = 'bodySm',
  align,
  testID,
}: {
  text: string;
  span: GrammarSpan | null;
  variant?: TextVariant;
  align?: 'left' | 'center';
  testID?: string;
}) {
  const segments = useMemo(() => highlightSegments(text, span), [text, span]);
  return (
    <AppText variant={variant} language="en" align={align} testID={testID}>
      {segments.map((segment, index) =>
        segment.role ? (
          <AppText
            key={index}
            variant={variant}
            weight="semibold"
            language="en"
            style={{ color: grammarColors[segment.role] }}
            testID={`grammar-target-${segment.role}`}
          >
            {segment.text}
          </AppText>
        ) : (
          <AppText key={index} variant={variant} language="en">
            {segment.text}
          </AppText>
        )
      )}
    </AppText>
  );
}
