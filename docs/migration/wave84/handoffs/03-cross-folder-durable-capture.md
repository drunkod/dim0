# Wave 84 / 03-cross-folder-durable-capture
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 2087d458ff00547d5b1f9f43941525e8b97fc844.
Specification: docs/migration/wave84/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave83/acceptance.md ; prior board-adoption and offline-markdown tests.
Reuse actual Wave83 BoardPersistence/IndexedDbEngine close/reopen proof, with two populated folders and empty sibling. Oplog changes first and last child in distinct folders; compare initial snapshot, parent mapping, frozen tail/request and exact retry without recapture.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-adoption-multi-folder-journal.test.ts output/webui/src/features/board/jazz/jazz-adoption-multi-folder-journal.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-adoption-multi-folder-journal.test.ts output/webui/src/features/board/jazz/jazz-adoption-multi-folder-journal.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-adoption-multi-folder-journal.test.ts
