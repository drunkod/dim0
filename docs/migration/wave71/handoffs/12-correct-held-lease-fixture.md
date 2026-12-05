# Wave 71 12-correct-held-lease-fixture
Issue https://github.com/drunkod/dim0/issues/134
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline 8f166fcf7def8a54b53fd064f7f3dc15d6155ea8; docs/migration/wave70/acceptance.md. Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Diagnostic showed held selector matched the missing-receipt lease because title fingerprint deliberately excludes request ID. Select exact receiptId AND requestId AND fingerprint, assert complete immutable identity and exclude fixture-only reservations. Preserve all test assertions, add handled rejection observation to avoid teardown masking primary error. Production code unchanged.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/account-cross-process.test.mjs output/integrations/patchboard/apps/server/test/account-cross-process.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/account-cross-process.test.mjs output/integrations/patchboard/apps/server/test/account-cross-process.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/account-cross-process.test.mjs
