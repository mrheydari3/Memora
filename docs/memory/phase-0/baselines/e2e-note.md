# e2e baseline note

`e2e-worktree.txt` is the full Playwright list reporter output for the run that
produced the Phase 0 numbers:

- command: `BASE_URL=http://localhost:8090 npx playwright test`
- server: `npx expo start --web --port 8090` started from this worktree
  (`/Users/mrh3ydari/Desktop/Memora-engine`), not the shared 8081 server
- workers: the config default (4)
- result: 121 tests, 119 passed, 2 failed, exit 1
- failures: `tests/e2e/phase7.spec.ts:11` ("a development preview removes a
  stale worker and never registers one", expected 0 registered workers, received
  1) and `tests/e2e/startup.spec.ts:27` ("every progress route waits for learning
  hydration before painting", expected no `screen-body` immediately after
  navigation, received 1).

Both specs are in the repository's own exclusion list for the production-export
run (`.github/workflows/ci.yml`, job `e2e (production export)`), i.e. they are
already known to depend on the dev server and its timing. Re-running them alone
with one worker failed the same way after an earlier solo run had passed, so they
are non-deterministic on this machine rather than broken by this branch. No test
file was edited in Phase 0.
