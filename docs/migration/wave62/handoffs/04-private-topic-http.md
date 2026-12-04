# Wave 62 04-private-topic-http
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9791cef6a4076f82cef1c209c50873365df9a6fe
GET/POST /patchboard-private/api/subscriptions after existing verified session and jazzAccountFor. Mandatory expected account header only a fence; authority remains verified session. POST same-origin, bounded strict JSON. GET returns {accountId,subscriptions}; POST {accountId,subscription,replayed}, 201 new/200 replay, conflict 409, unknown commit 503. Existing common 401/400/503 handling, no legacy fallback. Existing assistant-memory/thread route patterns.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
