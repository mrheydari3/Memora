/**
 * The semantic colour channel.
 *
 * Colour is information, so this channel never decides what a colour *is* — it
 * maps an intent's role onto a name the theme already owns. Two rules are
 * enforced by the shape of the API rather than by discipline:
 *
 *   - the return value is a token name, never a value, so no call site can
 *     introduce a hex string (the design-token gate would catch it, but the
 *     cheapest fix is to make it unrepresentable);
 *   - a role is always paired with something else in the UI — a label, a glyph,
 *     a position — because colour alone may not carry meaning.
 *
 * The channel is also the reason an outcome cannot paint itself: `outcome` is a
 * value the caller must already have, and a `null` outcome maps to `neutral`.
 */
import type { ColourRole, InteractionEvent, InteractionOutcome } from '../contract';
import { INTERACTION_PRESETS } from '../contract';
import type { ChannelDecision, SuppressionReason } from '../policy';
import type { DispatchStatus } from '../diagnostics';

/** The token names an interaction may resolve to. Nothing else is legal. */
export type ColourToken =
  | 'accentActive'
  | 'selectionSurface'
  | 'successSoft'
  | 'warningSoft'
  | 'errorSoft'
  | 'surfaceInset';

export type ColourDelivery = {
  status: DispatchStatus;
  reason: SuppressionReason | null;
  role: ColourRole;
  token: ColourToken | null;
};

/**
 * Role → token. `neutral` is a surface inset: a pressed state that carries no
 * semantic claim, which is what an answer *before* it is judged should look like.
 */
const TOKENS: Record<ColourRole, ColourToken | null> = {
  none: null,
  neutral: 'surfaceInset',
  accent: 'accentActive',
  success: 'successSoft',
  warning: 'warningSoft',
  error: 'errorSoft',
};

export type ColourChannel = {
  deliver: (event: InteractionEvent, decision: ChannelDecision) => ColourDelivery;
  /** The token an outcome maps to, for a screen that stores the state itself. */
  tokenFor: (outcome: InteractionOutcome | null) => ColourToken | null;
};

export function createColourChannel(): ColourChannel {
  const tokenFor = (outcome: InteractionOutcome | null): ColourToken | null => {
    switch (outcome) {
      case 'correct':
      case 'success':
      case 'achievement':
        return 'successSoft';
      case 'incorrect':
      case 'warning':
        return 'warningSoft';
      case 'error':
        return 'errorSoft';
      case 'neutral':
        return 'surfaceInset';
      default:
        return null;
    }
  };

  return {
    deliver(event, decision) {
      const role = INTERACTION_PRESETS[event.intent].colour;
      if (decision.status !== 'allowed' || role === 'none') {
        return { status: 'suppressed', reason: decision.reason ?? 'intent-silent', role, token: null };
      }
      const token = TOKENS[role];
      return token
        ? { status: 'dispatched', reason: null, role, token }
        : { status: 'suppressed', reason: 'intent-silent', role, token: null };
    },
    tokenFor,
  };
}
