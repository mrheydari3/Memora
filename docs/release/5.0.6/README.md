# 5.0.6 — the card reads itself aloud

| | |
| --- | --- |
| Branch | `release/5.0.6` |
| PR | **#77**, CI **13 of 13 green** on `71d0351` |
| Merge | `36c3785` (merge commit, `main`) |
| Deployment | `dpl_25qhs8EUa47GZRCBUKNHjU5iA8n4`, production, READY and promoted |
| Live status | `/`, `/session`, `/settings` all **200** |
| Live version | WebKit at 393 × 852 on the live Settings reads **5.0.6** |
| Gates | tsc 0 · design 0 · unit **877** · surfaces 16 · fixtures 13 · engine 169 · build 0 · boot 37 · sweep **288 route runs, 0 findings** · dev e2e **383** |

Hadi tested 5.0.5 on his iPhone. The page end is right. The sound is not: with
speech on, a card never speaks by itself. He said the word must play at the
moment the card **opens** — not after the answer is shown, and not after a tap
on the word.

This makes the card read its word as it opens. No stored data changes, no word
is scheduled differently, the layout is untouched, and the logo is the same.

## The cause

Four things had to be true for a card to speak, and the first one was missing.

1. **Nothing spoke when a card opened.** `components/session/VocabCard.tsx` drew
   a speaker button and called speech only when a thumb pressed it. The word
   that did exist, `ttsAutoPlay`, was read by `AudioButton` in listening
   practice and by nothing else; a search of the whole app found no other call
   site that speaks on a card opening. So the session was silent by design,
   whatever the settings said.
2. **Speech is off until the learner turns it on.** `ttsEnabled` is `false` in
   `defaultSettings`, which is deliberate: nothing may start talking on its own.
   That switch is in Settings → Study → Text-to-Speech.
3. **iOS refuses speech that does not start inside a tap.** WebKit plays the
   first utterance only from a real gesture and plays later ones freely. A card
   that opens is not a gesture, so even a card that called speech at the right
   moment was dropped by the phone with no sound and no error. The app had no
   unlock: nothing ever spoke that first, silent utterance.
4. **A late voice list could delay the read.** The engine fills its voice list
   after the document is ready; the web driver already waits for
   `voiceschanged`, so this was handled, and it stays handled.

## The fix

- **One read per card, at the open.** `services/speech/card-speech.ts` holds the
  decision as a latch keyed by the card: a card is read when it opens, the same
  card is never read twice (so the reveal and the re-renders an answer causes
  say nothing), and a card shown while speech is off is not consumed — turning
  speech on with that card open still reads it. `VocabCard` asks the gate in the
  same effect that stops the previous card, so one card's word can never overlap
  the next.
- **The first tap opens the engine.** `hooks/useSpeechUnlock.ts` is mounted at
  the root (`app/_layout.tsx`) and listens once for the first `pointerdown`,
  `touchstart` or `click`. Inside that tap it speaks one utterance of a full
  stop at volume 0: WebKit counts it as the utterance that opens the page, and
  nobody hears it. The listener then removes itself. The tap that starts a
  lesson is therefore the tap that lets every card in it read itself.
- **It says nothing while speech is off.** The unlock is silent and does not
  read the setting; the setting still decides everything that has a voice. The
  switch's own tap is a tap, so turning speech on also opens the engine.
- **No second voice, no late queue.** `services/tts-web.ts` leaves the queue
  alone while the silent unlock is in flight: a cancel in the same turn as the
  next `speak()` is the call iOS drops. A new card stops the old word before it
  speaks.
- **The Settings words are true again.** Text-to-Speech reads “Reads each word
  aloud as its card opens” / “Off — cards stay silent”, and Automatic playback
  now says what it really does: “In listening practice, plays the prompt as soon
  as it appears”.

![Settings → Speech in 5.0.6](settings-tts.png)

*Settings → Speech on the built export: the switch now says what it does, and
Automatic playback says what it really governs.*

`/level/[code]` and the rest of the app are unchanged. Nothing new was added to
`package.json`: `window.speechSynthesis` is the platform's own engine.

## Evidence

- `services/speech/card-speech.test.ts`: one read per open, never twice for one
  card, never on the reveal, nothing while speech is off, and a muted card still
  speaks if speech is turned on with it open. Plus one unlock for the first tap.
- `services/tts-core.test.ts`: the first tap unlocks once and the unlock speaks
  nothing; a platform that needs no unlock reports itself open.
- `tests/e2e/tts-iphone.spec.ts` (Chromium, iOS user agent, iPhone speech model):
  - a session opened by a real tap reads its word once, outside the tap, in
    `en-US`, on the iPhone; showing the answer does not read it again; the next
    card after a rating is read once;
  - a muted profile reads no card and asks the engine for nothing.
  Guard: with the card's read removed, the test fails with “opening the card
  never reached the speech engine”.
