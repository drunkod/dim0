# Wave64 06-global-code-client
Issue https://github.com/drunkod/dim0/issues/120
Pinned source https://github.com/drunkod/dim0/tree/fba4d9828dd962a89ff09ca2c26ae3cbb93fa829
Prior acceptance https://github.com/drunkod/dim0/blob/fba4d982/docs/migration/wave63/117-closure-review.md
Same adapter accepts explicit global capability discovery without thread/board ID; run requires threadId and valid current version closure, constructs global scoped URL without board_id. Existing board URLs unchanged; pre/post verify, consent gate, managed->BYOK on pre-run 429 only, no uncertain retry. Focused test checks global params and refuses missing thread before network; no real provider.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-code-services.ts output/webui/src/features/agent/jazz/jazz-code-services.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-code-services.ts output/webui/src/features/agent/jazz/jazz-code-services.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-code-services.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-code-services.test.ts output/webui/src/features/agent/jazz/jazz-code-services.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-code-services.test.ts output/webui/src/features/agent/jazz/jazz-code-services.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-code-services.test.ts
