# Wave 89 / 08-sequence-conflict-review-and-regressions
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 298b237ce204dc26bb9f5a39f037e5895b69957c.
Specification: docs/migration/wave89/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave88/acceptance.md ; prior board-adoption and offline-markdown tests.
Generalize canonical review using ordered composed union, preserve firstProposed for existing callers, final preview all entries. Exact full queue CAS in worker7. Memory/IndexedDB tests for 3/4/32, append stale/incomplete/hidden/mixed, first and mid-sequence conflicts, ordered replay with lost acknowledgements, explicit keep/apply, stale/role/identity/lifecycle checks, no duplicate dispatch.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-conflicts.ts output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-conflicts.ts output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-ordered-sequence.test.ts output/webui/src/features/board/jazz/jazz-offline-ordered-sequence.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-ordered-sequence.test.ts output/webui/src/features/board/jazz/jazz-offline-ordered-sequence.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-ordered-sequence.test.ts
