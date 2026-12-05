# Wave 82 / 10-exit-restart-and-qualification
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/81, https://github.com/drunkod/dim0/issues/115
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
After the real callbacks and canonical v2 read, explicit return stops all activity polling; re-enter and stop real disposable server instance, then reopen same data path and port with fresh tracker. Observe unknown during outage/restart, fresh actual epoch, zero old active state, preserved canonical ID/version/writer/content and no browser reload. Reuse original fixture grant, no new OAuth. Save exact trace/result and screenshots. Run one Vite build on archived sources and one optional real Helium subtest; required integration still includes all existing tests with opt-in branch disabled.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave82-continuous-activity-proof.mjs
/bin/mkdir -p output/docs/migration/wave82
/bin/cp expected/docs/migration/wave82/run-continuous-activity.sh output/docs/migration/wave82/run-continuous-activity.sh
/usr/bin/cmp expected/docs/migration/wave82/run-continuous-activity.sh output/docs/migration/wave82/run-continuous-activity.sh
/usr/bin/shasum -a 256 output/docs/migration/wave82/run-continuous-activity.sh
