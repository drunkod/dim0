# Wave 87 / 08-second-offline-text-editor
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Only eligible offline note with zero rows or exactly one appendable title-bearing row exposes title/pair edit. Capture predecessor at edit opening; initialize from latest saved fields; no-op/cancel preserves first; no third edit or mixed geometry. Display latest title and last pair body; on chained conflict show each exact recoverable draft with no auto-resolution. Preserve downloaded canonical display and previous controls.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/board/jazz
/bin/cp expected/webui/src/features/board/jazz/jazz-offline-reader.tsx output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/usr/bin/cmp expected/webui/src/features/board/jazz/jazz-offline-reader.tsx output/webui/src/features/board/jazz/jazz-offline-reader.tsx
/usr/bin/shasum -a 256 output/webui/src/features/board/jazz/jazz-offline-reader.tsx
