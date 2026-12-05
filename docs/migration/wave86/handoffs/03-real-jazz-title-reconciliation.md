# Wave 86 / 03-real-jazz-title-reconciliation
Issues: https://github.com/drunkod/dim0/issues/112
Pinned local baseline 85fe1339c3493b37fd222d6bd5cd0194af072ef0.
Specification: docs/migration/wave86/contract.md. Precedent: https://github.com/drunkod/dim0/issues/112 ; https://github.com/drunkod/dim0/issues/113 ; docs/migration/wave85/acceptance.md ; prior board-adoption and offline-markdown tests.
No production server writer change needed: same shared validator and all-row CAS before writing exact desired payload. Real Jazz tests title-only/pair one version each, labels/content metadata and siblings preserved, stale child/folder no receipt or partial writes, exact receipt restart, plain absent label creation/clear and later acknowledged tail, unchanged 500/2MiB. Use actual domain service.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/wave86-adoption-nested-title.test.mjs output/integrations/patchboard/apps/server/test/wave86-adoption-nested-title.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/wave86-adoption-nested-title.test.mjs output/integrations/patchboard/apps/server/test/wave86-adoption-nested-title.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/wave86-adoption-nested-title.test.mjs
