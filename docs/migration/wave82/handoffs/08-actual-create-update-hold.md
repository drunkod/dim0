# Wave 82 / 08-actual-create-update-hold
Issues: https://github.com/drunkod/dim0/issues/60, https://github.com/drunkod/dim0/issues/134
Pinned local baseline e0195c6b924cccccbfbd2c63cec64e24f2d2984a.
Specification: docs/migration/wave82/contract.md. Precedent: https://github.com/drunkod/dim0/issues/115 ; https://github.com/drunkod/dim0/issues/60 ; docs/migration/wave81/contract.md ; docs/migration/wave81/acceptance.md.
Actual Wave81 registered SDK create/update with one pre-existing fixture grant; use native typed Sheet payload template so rendered title/body are testable. Hold original result.wait via delayedWaits after canonical mutation but before callback returns. Wait for live browser active count, exact scope and lease count, release in finally. Canonical create v1 and update same ID v2/writer, original SDK return, real native REST readback and rendered title/body without reload. Never fake status, replay or new grant.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard/apps/server/test/helpers
/bin/cp expected/integrations/patchboard/apps/server/test/helpers/wave82-actual-activity-writes.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-actual-activity-writes.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/helpers/wave82-actual-activity-writes.mjs output/integrations/patchboard/apps/server/test/helpers/wave82-actual-activity-writes.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/helpers/wave82-actual-activity-writes.mjs
