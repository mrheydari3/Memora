# Motion and colour policy

## Motion

### There is no motion channel (1.1.0)

Interaction Engine 1.0.0 shipped a visual motion channel whose only consumer was
the animated destination icons: five vendored glyphs that registered a controller,
held a `progress` value and played a one-shot transform on every navigation. On a
real iPhone in Safari it read as heavy and laggy, so 1.1.0 removed it — the mode,
the components, the keyframes, the preference, the channel, the counters and the
tokens, rather than hiding it behind a flag.

What an interaction decides now:

| Channel | Decides | Report |
| --- | --- | --- |
| haptic | preference, then capability | `allowed` / `suppressed` / `unsupported` plus an owner |
| colour | silence and disabled only | `allowed` / `suppressed` plus a token name |

Screen and tab motion belongs to `motion/`, which is a rendering concern: it is not
an interaction outcome, it has no per-intent recipe, and the engine cannot reach it.
The consequence is measurable and recorded in
[the motion cost report](../stability/motion-cost.md).

### What still moves, and what governs it

| Motion | Where | Property | Governed by |
| --- | --- | --- | --- |
| Screen entrance | `motion/index.ts#useReveal` via `Screen` | opacity + translate | every focus, `motion.base` (260 ms), 8 px rise |
| List/stagger entrance | `RevealItem` | opacity + translate | mount, `motion.base`, 40 ms steps capped at eight |
| Tab lens | `LiquidTabBar` | translateX + width | `springLiquidTo`, then `springLiquidLayoutTo` |
| Sheet and menu presence | `usePresence` | opacity + translate | `motion.base`, exits capped at `motion.fast` |
| Press feedback | `Button`, `IconButton`, `HeaderIcon`, rows | scale | the shared press spring, from the press-in frame |
| Skeletons | `SkeletonBlock` | translateX shimmer | one shared loop while mounted |

These are the pre-Interaction-Engine numbers, restored after 1.1.0. 1.1.0 had
lightened them with the icons — a mount-only fade at `motion.fast`, four 24 ms
steps, and a lens whose width was written instead of sprung — and the owner asked
for the earlier feel back while keeping the icons still. `tests/ui/motion.test.ts`
pins each value.

Rules these keep:

1. **The icons stay still.** No destination glyph animates, registers a controller
   or holds a value; one `<Svg>` per destination, at its settled drawing.
2. **Page motion is the shell's, not the engine's.** The entrance belongs to
   `Screen`, the lens to `LiquidTabBar`, the press to the control. The engine has no
   motion channel and cannot start, stop or stagger any of them.
3. **A press is answered on the press frame.** The control's press-in runs before
   the engine's bookkeeping, so feedback is never queued behind it.
4. **One curve, one spring, short durations.** `EASE.standard` for entrances and
   `motion.spring` for presses; `motion.base` (260 ms) is the page step and
   `motion.fast` (160 ms) the shorter one.

### Reduced motion

`motion/index.ts#prefersReducedMotion` reads the OS setting on every start and also
honours the app's own **Reduce motion** setting, so either one is sufficient. When
either is on, every helper applies its end state on the same tick: the content is
never hidden, never mid-transform and never left behind a timing. That includes the
restored entrance, the 40 ms stagger, both lens springs and the press spring.

The animated icon mode used to have its own switch on top of this. It is gone; the
remaining preference is the one that now actually stops the remaining motion.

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
   `control-disabled` for both channels before any other rule is consulted, so a
   disabled control cannot get a colour transition even by accident.
5. **Colour is not gated by a preference.** Turning haptics off leaves colour intact:
   it is information, and removing it would remove meaning rather than decoration.

## Preferences

| Preference | Stored as | Default when absent | What it changes | What it must not change |
| --- | --- | --- | --- | --- |
| Haptic feedback | `hapticsEnabled` | on | the tactile channel only | motion, colour |
| Reduce motion | `motionPreference: 'system' \| 'reduced'` | `'system'` | the motion layer (`motion/`) only | tactile, colour |

The OS reduced-motion setting is not a preference and always wins over the second
row. Neither can reset the other, and neither writes anything on load. The
`animatedIconsEnabled` preference that 1.0.0 added is gone with the icons; a profile
that still stores it keeps working, because settings merge field by field and the
unknown key is simply not read.
