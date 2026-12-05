# Wave 88 / 11-type-and-post-commit-guard
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 444fec222eae0f39049f3e088f558d09d8be4c61.
Specification: docs/migration/wave88/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave87/acceptance.md ; prior board-adoption and offline-markdown tests.
Correct only the fixture type guard (n.data must exist to retain required SyncMeta); distinguish completed durable write from a late scope change that prevents navigation. No test assertion removed.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/local-note-move.test.ts output/webui/src/features/board/persist/local/local-note-move.test.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/local-note-move.test.ts output/webui/src/features/board/persist/local/local-note-move.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/local-note-move.test.ts
/bin/mkdir -p output/webui/src/features/board/harness/chrome
/bin/cp expected/webui/src/features/board/harness/chrome/local-note-move-dialog.tsx output/webui/src/features/board/harness/chrome/local-note-move-dialog.tsx
/usr/bin/cmp expected/webui/src/features/board/harness/chrome/local-note-move-dialog.tsx output/webui/src/features/board/harness/chrome/local-note-move-dialog.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/chrome/local-note-move-dialog.tsx
