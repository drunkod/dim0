# Wave65 02-newsletter-persistence
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior acceptance https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave64/acceptance.md
Original newsletter API https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/subscriptions.py
Use existing topic deterministic identity and transactional receipt patterns from Wave63. Confirm reservation write before invoking configured provider; only creator calls provider; duplicate, pending, failed or tombstoned replay returns current status and never dispatches again. Pass last 30 ready issues' URL/title history plus latest tracker only for matching topic version. Finish only original v1 pending issue while parent remains live and unchanged; late deletion or changed topic never restores content. List omits article, detail retains sources and tracker; read/edit/delete exact CAS receipt, no stale overwrite. Topic tombstone hides child list/detail and prevents re-creation. Unknown reservation stays pending, explicit delete/new issue recovery; no auto retry of uncertain provider call.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/newsletters.ts output/integrations/patchboard/apps/server/src/newsletters.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/newsletters.ts output/integrations/patchboard/apps/server/src/newsletters.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/newsletters.ts
