# Wave64 02-global-tool-registration
Issue https://github.com/drunkod/dim0/issues/119
Pinned source https://github.com/drunkod/dim0/tree/fba4d9828dd962a89ff09ca2c26ae3cbb93fa829
Prior acceptance https://github.com/drunkod/dim0/blob/fba4d982/docs/migration/wave63/117-closure-review.md
Register original configured web search independently of fetch, optional preview, and existing code interpreter via explicit global scope. Keep legacy fetchEnabled option for prior callers/tests; require confirmer; discover only enabled/selected services; preserve no-board tools on detached chat. Guard authoritative originating thread revision, scope, account and attachment before service dispatch and after result, using version closure advanced by durable saves. Expected-account header on same-origin web requests; no keyless provider redesign. Existing board membership checks unchanged. Cite only returned successful URLs; no fake search result.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.ts output/webui/src/features/agent/jazz/jazz-global-turn.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.ts output/webui/src/features/agent/jazz/jazz-global-turn.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-web-services.ts output/webui/src/features/agent/jazz/jazz-web-services.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-web-services.ts output/webui/src/features/agent/jazz/jazz-web-services.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-web-services.ts
