# Wave64 05-global-code-http-admission
Issue https://github.com/drunkod/dim0/issues/120
Pinned source https://github.com/drunkod/dim0/tree/fba4d9828dd962a89ff09ca2c26ae3cbb93fa829
Prior acceptance https://github.com/drunkod/dim0/blob/fba4d982/docs/migration/wave63/117-closure-review.md
Extract the existing code admission into testable module without changing sandbox service or provider parameters. Session-derived account required; board path preserves real membership check; explicit scope=global (no board_id) caps available pre-thread, run requires exact live owned global thread ID/version, denies foreign/deleted/board threads and stale version before provider. Same-origin POST, bounded body, original zod/429/503 behavior. No local execution or new credential store. Optional dependency port is in-process test injection only. Web endpoint expected-account header fenced if supplied by global adapter.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/assistant-code-route.ts output/integrations/patchboard/apps/server/src/assistant-code-route.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/assistant-code-route.ts output/integrations/patchboard/apps/server/src/assistant-code-route.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/assistant-code-route.ts
