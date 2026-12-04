# Wave65 04-newsletter-http
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior acceptance https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave64/acceptance.md
Original newsletter API https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/subscriptions.py
Integrate existing authenticated private route after session maps account. Strict account header, same-origin POST, bounded body, original topic+issue IDs; GET capabilities/list/read, POST generate/mutate. New completed create 201, replay 200, quota429/unavailable503/failed502/changed409; list read canonical, foreign not found. Await handler in existing outer try/catch. No legacy routes touched.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/private-board-routes.ts output/integrations/patchboard/apps/server/src/private-board-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/private-board-routes.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/newsletter-routes.ts output/integrations/patchboard/apps/server/src/newsletter-routes.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/newsletter-routes.ts output/integrations/patchboard/apps/server/src/newsletter-routes.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/newsletter-routes.ts
