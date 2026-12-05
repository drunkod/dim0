# Wave 89 / 09-sequence-editor-and-recovery-controls
Issues: https://github.com/drunkod/dim0/issues/113, https://github.com/drunkod/dim0/issues/112
Pinned local baseline 298b237ce204dc26bb9f5a39f037e5895b69957c.
Specification: docs/migration/wave89/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave88/acceptance.md ; prior board-adoption and offline-markdown tests.
Capture complete exact pending sequence when editor opens, use sorted effective values and shared append guard. No new geometry/body-only chain; cap text; all saved entries numbered uniquely for recovery, existing first/second names and single/geometry controls preserved. Existing onResolved removes all entry IDs. Only four new RU keys for these controls and move chooser.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-reader.tsx output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-reader.tsx output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-conflict-controls.tsx
/bin/mkdir -p output/webui/src/i18n/locales
/bin/cp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/cmp expected/webui/src/i18n/locales/ru.json output/webui/src/i18n/locales/ru.json
/usr/bin/shasum -a 256 output/webui/src/i18n/locales/ru.json
