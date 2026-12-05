# Wave 88 / 01-local-move-trace-and-plan
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 444fec222eae0f39049f3e088f558d09d8be4c61.
Specification: docs/migration/wave88/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave87/acceptance.md ; prior board-adoption and offline-markdown tests.
Current/original context menu has no manual move; CodeGraph + direct source trace. Pure preview uses exactly two root folders, original local canonical projection, existing shared Wave87 validator, strict parent-only change, exact frozen initial and acknowledged baseline validation and rejects pending tail or assets. No write on preview.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/docs/migration/wave88
/bin/cp expected/docs/migration/wave88/contract.md output/docs/migration/wave88/contract.md
/usr/bin/cmp expected/docs/migration/wave88/contract.md output/docs/migration/wave88/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave88/contract.md
/bin/mkdir -p output/webui/src/features/board/persist/local
/bin/cp expected/webui/src/features/board/persist/local/local-note-move-plan.ts output/webui/src/features/board/persist/local/local-note-move-plan.ts
/usr/bin/cmp expected/webui/src/features/board/persist/local/local-note-move-plan.ts output/webui/src/features/board/persist/local/local-note-move-plan.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/persist/local/local-note-move-plan.ts
