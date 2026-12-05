# Wave 89 / 07-ordered-draft-admission-and-replay
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 298b237ce204dc26bb9f5a39f037e5895b69957c.
Specification: docs/migration/wave89/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave88/acceptance.md ; prior board-adoption and offline-markdown tests.
32-entry bounded general sequence, entire immutable displayed pending prefix required in same transaction, consecutive safe expected versions, exact subject/account/board/entity, distinct requests, no mixed/reviewed/foreign. Keep single-row append compatibility and full-sequence no-op calculation. Shared outbox also owns atomic sequence replacement methods and composed patch. Existing replay loop remains unchanged; validate strict pending suffix at actual head dispatch and preserve receipt checks.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-note-outbox.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-markdown.ts output/webui/src/features/board/jazz/jazz-offline-markdown.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-markdown.ts output/webui/src/features/board/jazz/jazz-offline-markdown.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-markdown.ts
