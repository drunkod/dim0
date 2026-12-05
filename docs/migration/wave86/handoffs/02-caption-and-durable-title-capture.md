# Wave 86 / 02-caption-and-durable-title-capture
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
Caption updates only Markdown while retaining old label metadata; unstyled clear keeps prior behavior. Real BoardPersistence data.label oplog in two layers: title-only and pair with frozen initial label/style, exact new labels/body, original IDs/parents and unchanged request across IDB reopen. No capture/journal redesign.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/harness/shared-views
/bin/cp expected/webui/src/features/board/harness/shared-views/node-title-caption.tsx output/webui/src/features/board/harness/shared-views/node-title-caption.tsx
/usr/bin/cmp expected/webui/src/features/board/harness/shared-views/node-title-caption.tsx output/webui/src/features/board/harness/shared-views/node-title-caption.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/harness/shared-views/node-title-caption.tsx
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-title-body-journal.test.ts output/webui/src/features/board/jazz/jazz-adoption-title-body-journal.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-title-body-journal.test.ts output/webui/src/features/board/jazz/jazz-adoption-title-body-journal.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-title-body-journal.test.ts
