# Phase 9 — the visible one-time switch, and the device script

Status: built on `feat/memory-engin-7`. Nothing merged, nothing deployed.

This is the last piece between his phone and FSRS-7: one screen action that calls
`activateStoredEngineAllOrNothing` on the real store, and the test script for the
device evidence the split store still needs.

## Where it is, and what it is

**Settings → Memory engine.** No new route, no new navigation: the chapter sits on
the existing Settings screen, between *Review* and *Data*, in the room's own line
style.

- Before a switch: one line — **Switch to the new scheduler**, subtitle *"Same
  words, same progress, same due dates — each word's memory is rebuilt once"*.
- After a switch: **New scheduler — On** with *"6,080 of 6,080 words use it; any
  others keep their old schedule"*, and a second line — **Return to the previous
  scheduler**, subtitle *"Restores the copy saved before the switch; answers given
  after it are not in that copy"*.
- While a switch is partly on (a marker with legacy records), the value reads
  **Partly**, never On.

There is no automatic switch at boot and no partial mode. The action is the only
way in, and it either switches every word or changes nothing.

## The copy, exactly

**Confirmation chapter — “Switch the scheduler”**

> Memora rebuilds how it remembers each word from the answers already on this
> device. Your words, lessons, reviews, counters and due dates stay exactly as they
> are; only the scheduler's model of each word is replaced.
>
> It runs once for all 6,080 words, or not at all. Your library as it is now is
> copied first, so this screen can put it back.

Action: **Switch all 6,080 words** · *"Nothing is changed until you confirm"*.
Second action: **Not now** · *"Keep the current scheduler"*.

**While it runs — “Switching”**

> Reading your library… → Rebuilding each word from its answers… → Checking the
> result…
>
> 6,080 words. Leave this screen open until it finishes.

**Success**

> **Switched**
>
> 6,080 of 6,080 words now use the new scheduler.
> No word stayed on the old record.
> Due dates moved: 0. Review history and counters are unchanged.

**Refused — no room** (numbers come from the planner, nothing written)

> **Not switched**
>
> Switching this device to FSRS-7 needs about 7.12 MB of room for all 6,080 words,
> and 0.64 MB is free. Nothing was changed and the current engine keeps working.
>
> Nothing was changed. Your current scheduler keeps working.

**Refused — a word cannot be rebuilt** (the pass ran, then was undone)

> **Not switched**
>
> 12 of 40 words could not be rebuilt from their answers. Nothing is half switched:
> Memora put the library back exactly as it was before the switch.
>
> Your current scheduler keeps working on the library exactly as it was.

This second case is the one e2e exercises: a library with records that have no
replayable history cannot move wholly, so it must not move at all. The app restores
the snapshot it took before the pass, and the e2e test confirms the marker is gone
and no word carries FSRS-7 state afterwards.

**Return to the previous scheduler — “Return to the previous scheduler”**

> Memora restores the copy it saved just before the switch. That copy is the only
> way back: everything up to that moment returns exactly, but answers given after
> the switch are not in it and are no longer counted.

Action: **Go back and drop what came after** · *"Nothing is changed until you
confirm"*. Second action: **Stay on the new scheduler**.

Result:

> **Back on the previous scheduler**
>
> Memora restored the copy it saved just before the switch. Words, lessons, reviews
> and due dates are as they were then.
> N answers given after the switch were not in that copy and are no longer counted.

This is the honest version of "undo": it is a snapshot restore, and the copy says so
rather than implying the answers after the switch survive.

## How it is wired

`app/settings/index.tsx` calls `bootEngine()`, then
`activateStoredEngineAllOrNothing({ storage: currentLearningStorage(), engine, onPhase })`,
adopts the new root (`adoptExternal`), and builds the result from
`readLatestLearningState()` — the stored library, not the returned object. Counts
use the same test as the storage layer: a word is on the new scheduler only when its
record carries FSRS-7 fields and the model identity.

`onPhase` is new on the activation function: whole-library steps, not a fake
percentage.

Nothing in the UI can reach the batched (splitting) path, so no learner can produce
a partly switched library from this screen.

## Device evidence — what he must do

The split store has only ever run in Chromium. These are the taps, in order. Two
origins are needed:

- **Safari spot-check** (fast, works over the LAN): `http://172.20.10.2:8090` — the
  dev server currently running on the Mac with `--host lan`.
- **Installed PWA + offline** (needs HTTPS, because a service worker requires a
  secure context): the same project served through `expo start --web --tunnel
  --port 8091`. The URL it prints (`https://<random>.on.expo.app`) lives only while
  that command runs and changes each time, so ask for the current one or start it
  yourself and read the first line. At the time of writing the live tunnel is
  `https://c-centoucen-nfvhix-mxcf3x6mb2wzsxvm.on.expo.app` (it dies with the
  command).

One caution found while testing: do not leave the tunnel server running from this
folder while the test suite runs. With both Expo servers up, `phase7.spec.ts`'s
service-worker-removal test fails (it passes alone in 3.4 s with only the dev
server); stop the tunnel, or restart the dev server, before running e2e.

If macOS asks whether to allow incoming connections for `node`, allow it — otherwise
the phone cannot reach `172.20.10.2`.

### 1. Safari, LAN origin

1. Open `http://172.20.10.2:8090` in Safari.
2. Settings tab → scroll to **Memory engine** → tap **Switch to the new scheduler**.
3. Read the confirmation. Confirm it says *“for all N words, or not at all”*.
4. Tap **Switch all N words**. Expect the three phases, then either **Switched**
   with *“N of N words now use the new scheduler”* and *“Due dates moved: 0”*, or
   **Not switched** with a reason and “Nothing was changed”.
5. If it switched: pull to reload the page. The Memory engine chapter must read
   **New scheduler — On**, with the same N of N.
6. Open a word and answer one card. Reload. The word's state and the due date must
   be the ones the answer produced, not the pre-answer ones.
7. Scroll to **Developer · storage** (development builds only; it is compiled out of
   a production export) and copy the line. It reads:
   `Store: indexeddb · chunks in IndexedDB: N · persistent: yes · free: N MB ·
   scheduler: FSRS-7 · words on it: N/N`.

### 2. Installed PWA, HTTPS origin

1. Open the tunnel URL in Safari. Settings → Memory engine: if this is a different
   origin, it is a different library — switch there too, and note how many words it
   had.
2. Share → **Add to Home Screen** → open the installed app from the Home Screen.
3. Confirm the Memory engine chapter reads **New scheduler — On** and the developer
   line says `Store: indexeddb`, `chunks in IndexedDB:` greater than 0.
4. Turn on Airplane Mode, close the app from the app switcher, reopen it. It must
   open (service worker), and the library must still show every word and the same
   due counts.
5. With Airplane Mode still on, answer one card. The answer must be accepted and the
   next card shown; no save-error banner.
6. Turn Airplane Mode off, reload once. The answer from step 5 must still be there
   (ledger row, due date, word state).

### What to send back

For each origin: the **Developer · storage** line before and after the switch, the
result text exactly as shown (Switched or Not switched), and whether step 5–6 held
after reload. If the switch is refused, the numbers in the message are the evidence.

### What is not verified, stated plainly

- I have **not** run any of this on an iPhone or in Safari. Chromium is the only
  browser in the automated suite; the steps above are the evidence, and until they
  are done the split store is Chromium-verified only.
- iOS may evict IndexedDB for a site left unused for seven days; the app requests
  persistent storage and reports whether it was granted in that developer line.
- A tunnel URL is temporary and its library is separate from the LAN origin's.

## Why the first attempt on the phone could not succeed

Found by running the production build in WebKit at full-library size (6,080
words, `F4`): the switch returned **“Not switched — the current library could not
be preserved”**, in Chromium as well, and the same store switches fine at 1,000
words. The cause is a units bug, not Safari:

- the way back is a copy of the **root**, and the root lives in the local half
  (localStorage) while chunks live in IndexedDB;
- capacity was measured against the **bulk** budget (`navigator.storage.estimate()`,
  tens of gigabytes with IndexedDB) even when the write that was about to fail was
  a **local** one inside a 5 MiB bucket;
- with a monolithic root of a full library (3.3 MB), the copy needed a second
  3.3 MB in that 5 MiB bucket. The check passed, the copy threw `QuotaExceeded`,
  and the only thing a learner saw was one sentence with no bytes in it.

Fixed in three places, none of them a loosened check:

1. **Layout first.** Before the copy is taken, a library that is still monolithic
   is put into the chunked layout through the app's own transactional save — same
   state, so nothing about the library changes. The copy is then a few kilobytes
   that share the content-addressed chunks. At `F4` this is the difference between
   a switch that cannot run and one that finishes in about a second.
2. **Local bytes counted locally.** The root and its copy are now checked against
   the 5 MiB local ceiling, and a store that cannot hold them is refused *before*
   anything is written, with the bytes it needs and the bytes it has.
3. **Every failure carries numbers.** A copy that cannot be saved says how much it
   needed, how much was free and why; a commit that runs out of room says the same.
   The migration still takes its copy before writing, still verifies afterwards and
   still restores byte-for-byte, so a rollback leaves the library intact.

Visibility, so the next attempt is self-reporting: the four steps — **checking,
rebuilding, writing, verifying** — now run in a status line at the top of the
Memory engine chapter, where the row was tapped, not only in a chapter further
down the page. The line carries the word count while it runs and the reason and
numbers when it stops, so nothing depends on a console.

Verified in WebKit and Chromium against the production export: `F4`, 6,080 words,
`Switched`, 0 due dates moved, root 3.3 MB → 9.9 KB local. The developer line was
not needed for any of it.

## Gates

`tsc` clean; e2e **129 passed** (126 + the three switch tests: success, return,
refused-and-restored); unit 476 + 3; engine 158; storage suite 8 (new rollback test);
surfaces 11; fixtures 13; design clean; boot 26/26 on a fresh export. No test deleted
or skipped; no route, navigation, identity or FSRS policy change.

Bundle cost: entry 3,011,807 → **3,019,321 B (+7,514 B, +0.25%)**. The first cut
imported the scheduler and the migration statically into Settings and added ~133 KB
to the entry; both are now loaded on demand, which is why the number is small. The
developer panel is compiled out of the export (checked: the string is absent from
`dist`).

One environment note for the test record: with a second Expo server running from the
same folder (the tunnel), `phase7.spec.ts:11` fails and long route sweeps time out;
with only the dev server up the full suite is 129/129 in 4.8 minutes.
