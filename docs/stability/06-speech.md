# 06 — Speech (text-to-speech)

## The model

`services/tts-core.ts` owns the policy and is pure enough to test in Node; the
platform adapter is `services/tts-web.ts` (browser `speechSynthesis`) and
`expo-speech` on native. The rules the controller promises:

1. TTS off means no utterance at all — an absent preference is as silent as an
   off one.
2. **A new request stops the previous one.** Two utterances never overlap.
3. A language is spoken only by a voice that is actually installed; a missing
   Persian voice is a visible result, never an English fallback.
4. A card reads front then back under **one** stop, never a stop between halves.
5. Once the catalogue is warm, the first utterance is created inside the caller's
   own turn — the only way iOS starts it at all.

Each request takes a generation token. `speak()` bumps the generation and stops
the engine before starting; an older request that was still pending resolves as
`cancelled` instead of speaking over the newer one.

## What Stage C added

`services/tts-core.test.ts` grew four cases that use an adapter which stays open
until the test finishes it — the earlier fake resolved inside `speak()`, so it
could not observe anything between two utterances:

| Test | Property |
| --- | --- |
| "a second request cancels the first so two utterances never overlap" | only the newest utterance is live; the older resolves `cancelled` |
| "stopping for a route change cancels the utterance that is speaking" | `stop()` leaves nothing to overlap the next screen |
| "speech recovers after the app was away and stopped the engine" | an utterance stopped by the system does not wedge the controller |
| "a card stops once for the queue and never between its two halves" | one stop per card, both halves spoken |

All four pass (13/13 in `services/tts-core.test.ts`).

Route changes do not call the controller directly from the layout; the screen
that speaks stops on unmount through the same controller instance, and the
generation guard is what makes an in-flight utterance harmless either way.

## What the tests cannot show

- **Backgrounding on a real iPhone.** iOS Safari stops speech when the app goes
  to the background and may drop the utterance without an `onend`. The unit test
  simulates the stop; it cannot reproduce WebKit's own interruption. Pending
  physical verification (`12-release-report.md`).
- **Two utterances audibly overlapping.** The test proves the second request
  stops the first before it starts; hearing it needs a speaker.
- **A missing Persian voice.** The controller reports it, but whether a given
  iOS install has a `fa-IR` voice is a device property.
- **The first-tap gesture rule.** The DOM-timing property is unit-tested; whether
  Safari plays the first tap is a device question (PR #17 addressed it and the
  previous stage recorded the same limitation).
