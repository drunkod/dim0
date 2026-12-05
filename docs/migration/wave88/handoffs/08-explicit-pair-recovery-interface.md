# Wave 88 / 08-explicit-pair-recovery-interface
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 444fec222eae0f39049f3e088f558d09d8be4c61.
Specification: docs/migration/wave88/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave87/acceptance.md ; prior board-adoption and offline-markdown tests.
Extend existing review control with separate chain branch, canonical current/proposed regions, two explicitly labelled saved drafts and inherited-field copy. Same explicit Cancel, Keep current, Apply draft; no automatic decision. On success remove both IDs from state once then reread journal; unsupported chains remain recoverable, both downloaded and missing-replica paths. Existing single/geometry controls unchanged.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-reader.tsx output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-reader.tsx output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-reader.tsx
