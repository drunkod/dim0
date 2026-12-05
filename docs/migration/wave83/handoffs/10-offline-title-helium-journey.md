# Wave 83 / 10-offline-title-helium-journey
Issues: https://github.com/drunkod/dim0/issues/113, https://github.com/drunkod/dim0/issues/112
Pinned local baseline 041322417da04f395be8ba5fadf9458d2669af40.
Specification: docs/migration/wave83/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave82/acceptance.md ; prior board-adoption and offline-markdown tests.
Use only one disposable owner and its local browser session; run adoption and offline rename on one integrated frontend build with the installed Helium and persistent PWA profile. Cancel creates no draft, exact title survives cold offline restart, real server commits then lost response, exact receipt replay, independent same-account readback, concurrent rename preserves draft. No new grant or invitation; actual role denial covered separately by tests.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave83-offline-title-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
