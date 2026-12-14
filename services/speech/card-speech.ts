/**
 * The speak decision for a card that opens.
 *
 * One card, one utterance. A card is read as it opens, never when the answer is
 * revealed, never twice for the same card, and never at all when speech is off.
 * The gate holds only those two facts — the card it has already read, and
 * whether a real tap has unlocked the engine — so the rule is testable without
 * a browser, a card or a phone.
 *
 * 5.0.6 is why this file exists: the session card had a speaker button and no
 * automatic read, so a learner with speech on heard nothing when a card opened.
 * The read has to survive the re-renders a session makes (an optimistic answer,
 * a save result, a reveal), so the decision is a latch keyed by the card, not a
 * flag inside an effect that runs on every paint.
 */

export type CardSpeech = {
  /** The card this gate has already read, or null. */
  readonly read: string | null;
  /** Whether a real tap has unlocked the speech engine in this page. */
  readonly unlocked: boolean;
  /**
   * A real tap reached the app. True only for the tap that unlocked speech, so
   * a caller can treat the first press differently from every later one.
   */
  gesture: () => boolean;
  /**
   * The card is on screen. True means: read its front now, once.
   *
   * `enabled` is the learner's own switch. A false value never speaks and never
   * marks the card as read, so turning speech on while a card is open still
   * reads that card.
   */
  opened: (cardKey: string, enabled: boolean) => boolean;
};

export function createCardSpeech(): CardSpeech {
  let read: string | null = null;
  let unlocked = false;
  return {
    get read() {
      return read;
    },
    get unlocked() {
      return unlocked;
    },
    gesture: () => {
      if (unlocked) return false;
      unlocked = true;
      return true;
    },
    opened: (cardKey: string, enabled: boolean) => {
      if (enabled !== true) return false;
      if (read === cardKey) return false;
      read = cardKey;
      return true;
    },
  };
}
