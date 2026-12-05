# Wave 86 / 06-geometry-conflict-review
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
Separate geometry review/decision service reuses exact online scope and identity checks. One isolated position or size conflict, current writable nonpublic board, canonical exact identity/version and existing root/ungrouped/unpinned/asset-free eligibility, finite bounds and current minimum sizes. Compare canonical values and reviewed version/writer on both decisions; no fallback to downloaded geometry; keep unsupported/chained/deleted draft untouched.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-conflicts.ts output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-conflicts.ts output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-conflicts.ts
