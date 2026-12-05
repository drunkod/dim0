# Wave 85 / 07-explicit-conflict-review-interface
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 3bc257251acd6d927c939cc3df51ceda84e90830.
Specification: docs/migration/wave85/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave84/acceptance.md ; prior board-adoption and offline-markdown tests.
Reader and detached recovery expose review only for a single valid text conflict; online exact scope lifecycle guard; explicit fetch and side-by-side proposed/current title/body with version; cancel only local UI, Apply/Keep current call verified service, refresh journal after atomic decision. Failed/stale review hides comparison and retains draft. All labels localized; only new RU keys. Historical downloaded replica unchanged and clearly labeled.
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
