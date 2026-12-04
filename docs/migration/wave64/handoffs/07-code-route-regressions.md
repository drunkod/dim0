# Wave64 07-code-route-regressions
Issue https://github.com/drunkod/dim0/issues/120
Pinned source https://github.com/drunkod/dim0/tree/fba4d9828dd962a89ff09ca2c26ae3cbb93fa829
Prior acceptance https://github.com/drunkod/dim0/blob/fba4d982/docs/migration/wave63/117-closure-review.md
Real SQLite Jazz threads and board membership; controlled existing provider factory. Verify caps, valid global run exactly one sandbox lifecycle, wrong expected account/origin, foreign/board/missing/deleted/stale thread, injected scope, invalid input all no dispatch; configured/unconfigured 503; original valid board path and denied nonmember; no transcript mutation. Test dependency port only.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/assistant-code-route.test.mjs output/integrations/patchboard/apps/server/test/assistant-code-route.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/assistant-code-route.test.mjs output/integrations/patchboard/apps/server/test/assistant-code-route.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/assistant-code-route.test.mjs
