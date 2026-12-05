# Wave 87 / 10-ordered-offline-saves-helium-journey
Issues: https://github.com/drunkod/dim0/issues/112, https://github.com/drunkod/dim0/issues/113
Pinned local baseline 861614237bd42a8a3004106366759f913e623442.
Specification: docs/migration/wave87/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave86/acceptance.md ; prior board-adoption and offline-markdown tests.
Real download and offline pair editor, save first, reopen latest values, cancel second edit and assert exact first, then save second pair and reject third. Cold offline restart, route loss after real first Jazz commit, preserve both requests, cold online restart exact first receipt before second dispatch, assert first row absent at second HTTP request, two distinct committed receipts and versions 2/3, final actual canvas/canonical note and untouched fields. Same-owner disposable observer only, no grant. Integrate both journeys in one frontend build.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave87-offline-title-chain-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
