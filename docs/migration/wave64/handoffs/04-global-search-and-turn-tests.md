# Wave64 04-global-search-and-turn-tests
Issue https://github.com/drunkod/dim0/issues/119
Pinned source https://github.com/drunkod/dim0/tree/fba4d9828dd962a89ff09ca2c26ae3cbb93fa829
Prior acceptance https://github.com/drunkod/dim0/blob/fba4d982/docs/migration/wave63/117-closure-review.md
Use existing real agent loop with mocked canonical thread transport. With no board and fetch disabled, approved configured search makes one selected-engine POST, declined only discovers caps (zero search dispatch), exact citation passed to model. Unconfigured search remains hidden; fetch works independently. Global code sends origin thread version after user persistence, no board ID, output reaches model and final committed version. Preserve all prior attached note/document tests.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
