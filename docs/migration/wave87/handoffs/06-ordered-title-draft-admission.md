# Wave 87 / 06-ordered-title-draft-admission
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Opt-in appendAfter exact saved predecessor, only one pending title-bearing draft at original base, same scope, valid non-reviewed shape, all immutable identity fields and patch, unique fresh request, no hidden/mixed/third row. Atomically put second without editing first. Both save functions use effective latest text for no-op validation and exact UI predecessor, existing API calls unchanged. Offline consumer verifies unfiltered exact head before every dispatch; expected-account initial read for strict text.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-note-outbox.ts output/webui/src/features/board/jazz/jazz-note-outbox.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-note-outbox.ts
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-markdown.ts output/webui/src/features/board/jazz/jazz-offline-markdown.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-markdown.ts output/webui/src/features/board/jazz/jazz-offline-markdown.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-markdown.ts
