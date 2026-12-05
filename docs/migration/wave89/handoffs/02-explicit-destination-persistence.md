# Wave 89 / 02-explicit-destination-persistence
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 298b237ce204dc26bb9f5a39f037e5895b69957c.
Specification: docs/migration/wave89/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave88/acceptance.md ; prior board-adoption and offline-markdown tests.
Keep existing two-folder implicit compatibility, require explicit ID for larger layouts, plan every eligible choice from one durable snapshot and exact journal. Confirm against selected ID with same frozen signature, seq and transaction; one parent-only op, no write on preview or cancel.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/local-note-move-plan.ts output/webui/src/features/board/persist/local/local-note-move-plan.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/local-note-move-plan.ts output/webui/src/features/board/persist/local/local-note-move-plan.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/local-note-move-plan.ts
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/board-persistence.ts output/webui/src/features/board/persist/local/board-persistence.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/board-persistence.ts output/webui/src/features/board/persist/local/board-persistence.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/board-persistence.ts
