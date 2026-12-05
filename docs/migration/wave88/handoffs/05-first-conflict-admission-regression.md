# Wave 88 / 05-first-conflict-admission-regression
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 444fec222eae0f39049f3e088f558d09d8be4c61.
Specification: docs/migration/wave88/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave87/acceptance.md ; prior board-adoption and offline-markdown tests.
Two real outbox consumers in Memory/IDB with existing controlled CAS 409 fixture, actual ordered immutable saves and single first dispatch; successor stays pending, old single review refuses, new exact pair review reads canonical values without mutating. Also role denial marks both, restored role required before review.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-chain-conflict-admission.test.ts output/webui/src/features/board/jazz/jazz-offline-chain-conflict-admission.test.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-chain-conflict-admission.test.ts output/webui/src/features/board/jazz/jazz-offline-chain-conflict-admission.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-chain-conflict-admission.test.ts
