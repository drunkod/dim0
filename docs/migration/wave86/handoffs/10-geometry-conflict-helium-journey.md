# Wave 86 / 10-geometry-conflict-helium-journey
Issues: https://github.com/drunkod/dim0/issues/112, https://github.com/drunkod/dim0/issues/113
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
Real offline downloaded-board position and size controls, cancel and persist two independent drafts through cold restart. Same-owner second context modifies move/size before reconnect, both original attempts conflict. Review exact canonical/proposed geometry, cancel, Keep current size with zero additional mutation, apply move fresh request and exact account header. Real commit then lost reply, cold restart exact format receipt replay, canonical geometry and all unrelated payload fields readback, v2 to v3 only once. Old geometry request headers/format unchanged. Both new journeys share one browser build.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave86-offline-geometry-conflict-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave86-offline-geometry-conflict-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave86-offline-geometry-conflict-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave86-offline-geometry-conflict-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave86-offline-geometry-conflict-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
