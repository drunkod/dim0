# Wave 86 / 08-geometry-conflict-recovery-interface
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
Extend shared review UI with discriminated geometry/text comparisons, show exact saved/current coordinates or dimensions under existing headings, same explicit Cancel/Keep current/Apply draft. Existing reader and detached recovery expose only one valid conflict per entity. New localized labels only; preserve all old text UI and copy.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-reader.tsx output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-reader.tsx output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
