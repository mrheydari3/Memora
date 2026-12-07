# The event contract

`services/interaction/contract.ts` is the whole vocabulary. This document is the
human-readable version of it, and `contract.test.ts` keeps the two identical.

## The event

```ts
type InteractionEvent = {
  id: string;                    // i1, i2, … per session
  intent: InteractionIntent;     // closed union, 26 members
  target: string;                // local id: tab:home, rating:3, control:abc123
  modality: InteractionModality; // touch | mouse | keyboard | assistive | gesture | outcome
  phase: InteractionPhase;       // the lifecycle, below
  parentId: string | null;       // the press an accepted event belongs to
  at: number;                    // monotonic ms from the engine clock
  outcome: InteractionOutcome | null;
  permission: 'granted' | 'denied';
};
```

**What is not in it, deliberately:** no word, no card, no deck, no rating value, no
interval, no review timestamp, no learner id, no free text. `target` is validated
against `/^[a-z][a-z0-9]*([.-][a-z0-9]+)*(?::[a-z0-9._-]+)?$/`, so a Persian word,
a space or a sentence cannot become an event field. A test asserts the exact key
set, and another asserts the serialised event contains none of `word`, `deck`,
`ledger`.

This matters because the brief said two things that sound similar and are not:
*"decorative interaction events must never enter the learning ledger"* and
*"scheduling must never depend on this engine"*. Both are true here, and the second
is enforced structurally: the core cannot import the engines or the stores.

## The 26 intents

| Group | Intents |
| --- | --- |
| Actions | `action.activate`, `action.complete` |
| Destinations | `nav.goto`, `nav.back`, `nav.drag.start`, `nav.drag.commit`, `nav.drag.cancel` |
| Surfaces | `overlay.open`, `overlay.close` |
| Choices | `filter.toggle`, `chooser.open`, `setting.toggle`, `preference.change` |
| Learning | `review.rate`, `review.undo`, `answer.select`, `session.start`, `word.save`, `word.remove` |
| Outcomes | `outcome.correct`, `outcome.incorrect`, `outcome.success`, `outcome.warning`, `outcome.error`, `outcome.achievement` |
| Silence | `none` |

`none` is a first-class value, not a missing one. It is what makes "this control
acts without feedback" expressible, and it is the reason the old overlay bug is now
unrepresentable rather than merely fixed.

## The lifecycle

```
idle → pressed → accepted → committed → outcome → settled
              ↘ cancelled     ↘ rejected     ↘ failed
```

| Phase | Meaning | Cue |
| --- | --- | --- |
| `pressed` | A finger is down and may still leave | none — reversible, and the coordinator reports `press-incomplete` |
| `accepted` | The interaction is real | exactly one, per the preset |
| `committed` | Point of no return for the app's own command | none (no second cue) |
| `outcome` | A real result arrived | one outcome cue |
| `settled` | Stable end state, with a measured duration | none |
| `cancelled` | Released away, or a drag abandoned | none |
| `rejected` | Refused before any channel ran (`no-outcome`, `invalid-target`) | none |
| `failed` | A channel failed; the action still ran | none |

The rules the brief asked for, and where each one lives:

- **Press feedback is reversible.** `pressed` emits no tactile cue, and a cancelled
  press dispatches nothing (`coordinator.test.ts`).
- **One physical cue per accepted interaction.** The tactile channel is only asked
  at `accepted` or later; the dedupe exemption for `pressed` exists precisely so
  the acceptance is not swallowed.
- **Outcome animations wait for real outcomes.** `deliver({intent:'outcome.*'})`
  with `outcome: null` is refused with `no-outcome` before any channel runs.
- **Navigation never waits on an animation.** Channels are called synchronously and
  their failures are caught; the caller's `onPress` runs immediately afterwards. No
  `await`, no promise returned to the command.
- **An animation never submits a rating.** The motion channel has no reference to
  the store, the engines or the router, and cannot obtain one.
- **Interruption never cancels a committed action.** `cancel()` changes the
  event's phase; it has no callback into the app.
- **No accidental cascades.** Ownership is single: the trigger owns the cue, a
  surface's lifecycle owns none.

## The preset registry

One row per intent, and the contract test refuses a missing or extra row:

```ts
type InteractionDescriptor = {
  haptic: HapticEvent | null;  // the semantic preset, or explicit silence
  motion: MotionRecipe;        // none | press | destination | outcome | overlay
  colour: ColourRole;          // none | neutral | accent | success | warning | error
  outcome: boolean;            // may carry a real result
  cooldown: number;            // per-key, milliseconds
  priority: 0 | 1 | 2 | 3;     // direct feedback, outcomes, navigation, decorative
};
```

Calibration is inherited where a matching haptic preset already existed, so the
phone's feel does not change. The four rating weights are preserved through the
target rather than flattened: `review.rate` with `rating:1…4` maps to
`reviewAgain/Hard/Good/Easy`, and a test asserts the four remain distinguishable on
a native driver.

## Delivery

```ts
deliverInteraction({
  intent, target, modality?, phase?, parentId?, disabled?, dedupe?, outcome?
}) → { event, decisions, channels, duplicate, rejected }
```

`deliverInteraction` never throws. If the coordinator itself were to fail, the
runtime returns a `none` event rather than propagating: a feedback failure must
never interrupt the user's action, including a failure in the engine that exists to
guarantee that.
