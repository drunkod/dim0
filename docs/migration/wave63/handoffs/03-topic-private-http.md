# Wave 63 03-topic-private-http
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/325a37af8464c600424d5b2e5431743252b4877b
Wave62 specification and proof https://github.com/drunkod/dim0/blob/325a37af/docs/migration/wave62/acceptance.md
POST /patchboard-private/api/subscriptions/mutate after authenticated session and mapped Jazz account; mandatory expected-account fence, same-origin check, strict body through shared service, success 200; invalid body 400, unauthenticated 401, wrong expected account 403, missing/deleted topic 404, stale/conflicting receipt 409, unknown commit 503. Existing GET/POST create/list unchanged except versioned response. No legacy fallback.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
