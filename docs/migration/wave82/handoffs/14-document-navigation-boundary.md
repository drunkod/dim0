# Wave 82 / 14-document-navigation-boundary
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/81
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Second run reached real active and zero native writes, then failed on raw framenavigated event count. Distinguish same-document navigation from actual main-frame document request; existing navigateStyled may retry before readiness. Record main-frame document requests (isNavigationRequest/resourceType=document/frame=mainFrame), pin count and route notifications at the ready board before entering observation, require no new document requests, unchanged exact board URL and no departure afterwards. Preserve all prior assertions and record initial/after-ready counts. Do not retry mutation; integrator creates fresh isolated fixture and reuses built frontend. No production edits or grants. See docs/migration/wave82/contract.md.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
