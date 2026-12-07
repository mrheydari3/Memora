# Motion and colour policy

## Motion

### Priority

| Priority | Kind | Examples | May be dropped under load? |
| --- | --- | --- | --- |
| 0 | Direct interaction feedback | press scale, chip fill, toggle knob | no |
| 1 | Learning outcomes | correct/incorrect, achievement, session complete | no |
| 2 | Navigation and transitions | destination icon, lens, sheet presence | icon only |
| 3 | Decorative | reveal, shimmer | yes |

The preset registry carries the priority, so it is a property of the intent rather
than a decision each component takes.

### The one-shot controller

`motion/index.ts#playOneShot` is the only animation starter the icons use, and the
design gate enforces that (`raw-animation: Animated.timing outside motion/`). Its
contract:

- **one-shot** — never `Animated.loop`; a test asserts the absence.
- **controlled playback** — a play always rewinds to 0 first.
- **cancellation** — `stop()` stops the timing and sets the settled value.
- **replay** — a second play replaces the first instead of stacking two timings on
  one value.
- **stable final state** — an interrupted run still ends at progress 1, and an
  unmount settles before disposing.
- **route cleanup** — the effect's cleanup stops the timing.
- **visibility** — a hidden document settles the icon; the next play restarts from 0.
- **rapid-interaction protection** — the icon holds a single handle, replaced on each
  press.

### Reduced motion

`playOneShot` checks `prefersReducedMotion()` itself, and the icon's permission also
includes the stored preference, so there are two independent reasons to hold still
and either is sufficient. The substituted state is **the same artwork at progress
1** — never a different silhouette, so a reader who asked for less motion does not
get a different-looking dock.

### Ordering with the destination

The dock's lens spring (`springLiquidTo` / `springLiquidLayoutTo`) is unchanged and
unowned by this engine. The destination icon animates from the motion channel when
the `nav.goto` event arrives, which is the same press that starts the lens. They
share the press, not a clock: the lens settles geometry, the icon settles the glyph,
and neither waits for the other.

## Colour

### The channel

The policy resolves a **role**, the channel maps it to a **token name**, and the
screen reads the token. No value is ever produced by the engine.

| Role | Token | Used for |
| --- | --- | --- |
| `neutral` | `surfaceInset` | a chosen answer before it is judged |
| `accent` | `accentActive` | selection, activation |
| `success` | `successSoft` | correct, complete, achievement |
| `warning` | `warningSoft` | not quite, undo, attention |
| `error` | `errorSoft` | failure |
| `none` | — | silence (icon-only intents) |

### Rules

1. **Nocturne Focus only.** The token set above already exists in
   `theme/palette.js`; this work added no colour value. `npm run check:design`
   confirms no raw colour outside `theme/` (71 files checked).
2. **Never colour alone.** Every place an outcome changes colour also changes a
   word: the session footer says "Correct" / "Not quite" and sets
   `role="alert"`; tags carry text; the rating tiles carry their labels.
3. **No rainbow, no decorative glow.** One hue per meaning, and the same hue
   everywhere that meaning appears.
4. **Disabled controls never animate and never tint.** The policy returns
   `control-disabled` for all three channels before any other rule is consulted, so
   a disabled control cannot get a colour transition even by accident.
5. **Colour is not gated by a preference.** Turning animated icons off or haptics off
   leaves colour intact: it is information, and removing it would remove meaning
   rather than decoration.

## Preferences

| Preference | Stored as | Default when absent | What it changes | What it must not change |
| --- | --- | --- | --- | --- |
| Haptic feedback | `hapticsEnabled` | on | the tactile channel only | motion, colour |
| Animated icons | `animatedIconsEnabled` | on | the motion channel only | tactile, colour |
| Motion | `motionPreference: 'system' \| 'reduced'` | `'system'` | the motion channel only | tactile, colour |

The OS reduced-motion setting is not a preference and always wins over the third
row. None of the three can reset another, and none writes anything on load.
