# Wave 87 / 11-sheet-rendering-browser-correction
Issues: https://github.com/drunkod/dim0/issues/113
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Original combined browser run passed sibling move and all chain transport/journal/canonical assertions through final version 3, but failed DOM text lookup for built-in rectangle (rectangle maps to rect canvas renderer). Use an eligible ordinary Sheet fixture with the actual DOM body and caption; keep every mutation/receipt/restart/identity assertion, persist canonical proof before rendering, explicit final rendering stage. Test-only change, no production changes.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
