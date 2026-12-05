# Competitive research

Scope: what the four most relevant products do for vocabulary retention, and what Memora 4.0 should
copy, adapt or refuse. Sources are linked; claims are limited to what those sources actually say.

## Duolingo

- Its method whitepaper describes lessons designed to draw attention to what matters "without the
  need to rely on explicit introductory overviews", with "careful repetition of content with the
  right amount of variation", and spaced repetition delivered through personalised practice
  (Birdbrain). — [The Duolingo Method](https://duolingo-papers.s3.amazonaws.com/reports/duolingo-method-whitepaper.pdf)
- The 2022 home-screen redesign replaced the skill tree with a linear path, grouped into units, with
  practice built into the path. — [The science behind the redesign](https://blog.duolingo.com/new-duolingo-home-screen-design)
- Duolingo's own 2024 report on the path design says the path "takes longer to complete and leads to
  better proficiency outcomes than the tree", and that 67% of Spanish and 69% of French learners
  reached A2 or higher after the A2 content. — [Path whitepaper (2024)](https://duolingo-papers.s3.amazonaws.com/reports/Duolingo_whitepaper_language_read_listen_write_speak_2024.pdf)
- Course structure (as measured in a peer-reviewed evaluation of the older tree): each skill had
  five difficulty levels with four to five lessons each. — [Jiang et al., *Foreign Language Annals* (2021)](https://onlinelibrary.wiley.com/doi/full/10.1111/flan.12600)
- Proficiency outcomes are measured with independent tests, e.g. A2 content reaching Intermediate
  High on STAMP reading/listening. — [CALICO Journal (2024)](https://utppublishing.com/doi/10.1558/cj.26704)

**Adopt:** one obvious next step; a path that is a sequence, not a catalogue; practice inside the
product rather than a separate mode behind a menu.
**Adapt:** Duolingo optimises for a four-skill language course. Memora is vocabulary recall only, so
the path is 12-word lessons and the "unit" is a level, not a grammar concept.
**Refuse:** points, leagues and streak pressure as the primary motivation. They are absent from the
prototype; the daily goal and a plain streak counter are the only motivational surfaces.

## Anki + FSRS

- Anki exposes **desired retention** as a deck option with a 0.90 default, and its manual warns that
  pushing it very high (above ~0.97) sharply increases workload. — [Anki manual, deck options](https://docs.ankiweb.net/deck-options.html)
- FSRS models three variables per card (difficulty, stability, retrievability) and schedules from
  them; `ts-fsrs` 5.4.1 is the implementation Memora already depends on. — [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs)

**Adopt:** real FSRS scheduling with interval previews on the rating keys; four ratings; an undo for
the last rating.
**Adapt:** Anki asks the learner to judge recall on four buttons with no explanation. Memora shows
the intervals, states that the four keys are a self-report, and hides the parameters (retention,
steps) as facts in Settings rather than knobs.
**Refuse:** deck building, note types, plugins and per-deck option mazes. 4.0 has one fixed
curriculum, one queue, one preset.

## Quizlet

- Separates study modes (Learn, Flashcards, Match, Test) from the card set, and its Learn mode
  adapts which question types it presents based on answers. — [Quizlet](https://quizlet.com)

**Adopt:** several practice shapes over the same content, chosen by the learner.
**Adapt:** Memora's nine modes each state their purpose and **never** alter scheduling, which
Quizlet's mixed model does not distinguish. The rule is enforced in code and covered by a
walkthrough check.
**Refuse:** user-generated sets as the primary unit. The 4.0 curriculum is fixed by design.

## Busuu

- CEFR-aligned courses with human feedback from a community of speakers. — [Busuu](https://www.busuu.com)

**Adopt:** CEFR as the organising vocabulary for levels, with named level descriptors.
**Adapt:** Busuu's value is human correction. Memora is offline and account-free, so the prototype
does not promise correction; it promises recall measurement and says plainly that vocabulary recall
is not a CEFR certificate.
**Refuse:** social features in v4.0 — they need accounts, moderation and a server.

## What this means for Memora 4.0

1. **Sequence beats catalogue.** Duolingo's own data says the guided path outperforms the tree. A
   fixed 60-lesson path with a single recommended next action is the strongest structural bet.
2. **Scheduling must be visible but not tunable.** Anki proves FSRS works; Anki also proves that
   exposing every parameter overwhelms normal learners.
3. **Practice needs a firewall.** Every competitor mixes practice and scheduling; the prototype
   separates them so a guessed answer cannot fake mastery.
4. **No research claim we cannot source.** We found no publicly accessible study isolating
   vocabulary-only outcomes at C1 for Persian speakers. The prototype therefore avoids efficacy
   claims and limits itself to what it measures: recall, intervals and coverage.

## Method and limits

Desk research only: vendor documentation, published papers and product pages, read in this session.
No competitor app was instrumented, no user testing was performed, and no usage data was obtained.
Where a claim could not be sourced it is not made.
