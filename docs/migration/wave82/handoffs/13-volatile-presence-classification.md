# Wave 82 / 13-volatile-presence-classification
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/81
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Correct only the false-positive browser write assertion observed in the initial continuous rehearsal. The actual presence POST at private-board-routes.ts:799 calls canvasPresence.update; canvas-presence.ts holds volatile per-board Map state and reads role/folder, not canonical entity writes. Count exact POST /canvas/presence independently and require its board_id to match. Do not exempt any other canvas POST or assistant-model completion. Preserve real status/SDK/Jazz/restart assertions. Record presence count and zero native entity/model writes. No production edits or grants. See docs/migration/wave82/contract.md and Wave81 acceptance. Integrator alone checks and reruns the same built frontend.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave82-helium-activity-observer.mjs
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
