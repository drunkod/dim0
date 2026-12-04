# Wave 60 03-frontend-capture-and-journal
Issue https://github.com/drunkod/dim0/issues/112
Pinned source https://github.com/drunkod/dim0/tree/0131804d3c3aab843368e4ac185a0e6d9eaa56a5
Reuse captureEntities, validateProtectedAdoptionTail and immutable journal. Neither caller requires nonempty returned IDs, so no additional runtime branch needed. Document contract; add initial and tail lost-response tests for both shapes and invalid structure/body changes. No change to transport, CAS or stored journal.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-board-adoption.test.ts output/webui/src/features/board/jazz/jazz-board-adoption.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-board-adoption.test.ts output/webui/src/features/board/jazz/jazz-board-adoption.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-board-adoption.test.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/promote-local-jazz-board.ts output/webui/src/features/board/jazz/promote-local-jazz-board.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/promote-local-jazz-board.ts output/webui/src/features/board/jazz/promote-local-jazz-board.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/promote-local-jazz-board.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-board-adoption.ts output/webui/src/features/board/jazz/jazz-board-adoption.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-board-adoption.ts output/webui/src/features/board/jazz/jazz-board-adoption.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-board-adoption.ts
