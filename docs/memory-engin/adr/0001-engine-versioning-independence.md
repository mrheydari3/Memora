# ADR 0001 — The memory engine has its own version

- **Status:** Accepted
- **Date:** 2026-12-06
- **Phase:** 0

## Context

Memora today ships one version number, `4.0.0` (`package.json`). That number
describes the application: the routes, the Nocturne Focus surfaces, the
curriculum pack, the storage layout and the scheduler, all together. Its
`CHANGELOG.md` therefore mixes UI repairs, storage changes and scheduler changes
under the same three digits.

Memory Engin 7.0 introduces a second thing that has to be versioned: the memory
engine itself — the model, its parameters, the learning event ledger, the
projections derived from the ledger (mastery, difficulty, mistakes, skills,
planning) and the rules that turn an answer into a schedule. The owner's brief
names that engine version directly: **7.0.0**, while the app remains 4.0.0.

These two streams change for different reasons and at different speeds. A
contrast pass, a tab-bar repair or a copy change moves the app and must not
imply a different memory model. A new FSRS weight set, a mastery definition or a
planner rule moves the engine and must be visible to the code that has to decide
whether stored evidence was produced by the same rules it is now being read
with.

## Decision

1. **The engine is versioned separately from the app.** `7.0.0` is the engine
   version for this programme; `4.0.0` stays the application version.
2. **The engine version is a fact about stored data, not only about the code.**
   When Phase 1 introduces the engine record, it writes the engine version, the
   model identity (`FSRS-7`), the parameter/weights identity and the projection
   version next to the data they produced. A reader can then tell which rules
   produced a stored projection without consulting a release note.
3. **Independent streams, one lockstep rule:** a change to how a stored number is
   derived is an engine change and bumps the engine version, even if the app
   version does not move. A change that does not touch stored meaning (a label, a
   colour, a route) never bumps the engine version.
4. **No coupling by convenience.** The engine version is not computed from the
   app version, and the app version is not computed from the engine version.

## Alternatives rejected

- **One version for both, engine follows the app.** Rejected: it makes every UI
  release look like a memory-model release, so it is impossible to say from a
  version number whether stored mastery was produced by the rules now reading
  it. It also forces a choice between stalling the engine behind app work and
  pretending a UI fix changed memory behaviour.
- **No engine version at all; infer the engine from the stored schema shape.**
  Rejected: schema shape moves in steps (a new field arrives in one phase, is
  populated in another), so the same shape can carry data produced by two
  different rule sets. Inference also fails after a partial write, which is
  exactly the state the recovery paths exist for.
- **A build hash as the engine identity.** Rejected: a build changes for reasons
  that have nothing to do with the engine, so it identifies a binary, not a
  behaviour. It cannot answer "is this mastery number still valid?".
- **Version the engine inside the app version's pre-release channel
  (`4.0.0-engine.7`).** Rejected: still one ordered stream, still ambiguous once
  the app moves to 4.1.0.

## Consequences

- Two version numbers must be kept correct and displayed honestly wherever
  diagnostics are shown (Settings, export, backup metadata). The baseline
  records both (`app` 4.0.0, `engine` 7.0.0-to-be).
- Documentation, fixtures and later phase specs must name which stream they
  change. This folder's documents do that explicitly.
- A stored projection carries provenance: engine version + model + weights
  identity. Phase 7 (projections) can therefore refuse to trust a projection
  written by different rules instead of silently reinterpreting it.
- Release notes must state the engine version whenever stored meaning changes,
  and "no engine change" whenever it does not.
- The cost is bookkeeping the owner will see in two places; the benefit is that
  "did this fix change my schedule?" has a factual answer.
