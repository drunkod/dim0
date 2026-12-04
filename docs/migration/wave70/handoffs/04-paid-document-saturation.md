# Wave 70 04-paid-document-saturation
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/c8223e22c01c294532201427d327a9b3e0e37089
Prior acceptance https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits, pushes, merges or permissions changes. Execute these exact copy and comparison commands only.
Wave69 real Jazz fixture pattern; synthetic account entitlements only. Test Basic 10/11 and Plus 25/26, full count, receipt and quota version, replacement/replay, restart. No Stripe requests.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/document-quota-paid.test.mjs output/integrations/patchboard/apps/server/test/document-quota-paid.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/document-quota-paid.test.mjs output/integrations/patchboard/apps/server/test/document-quota-paid.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/document-quota-paid.test.mjs
