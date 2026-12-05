# Wave 87 / 03-durable-parent-move-capture
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Use BoardPersistence real oplog data.parentId update in IndexedDB, freeze exact original command and previous rows; assert only destination changes, new captured sequence and request survive reopen; exact replay without recapture. No production capture redesign.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-sibling-move-journal.test.ts output/webui/src/features/board/jazz/jazz-adoption-sibling-move-journal.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-sibling-move-journal.test.ts output/webui/src/features/board/jazz/jazz-adoption-sibling-move-journal.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-sibling-move-journal.test.ts
