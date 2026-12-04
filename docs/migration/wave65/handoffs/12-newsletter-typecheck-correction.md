# Wave65 corrective printing press — typecheck
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior acceptance https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave64/acceptance.md
Server sources are Zod-validated JSON with optional fields; serialize and parse before assigning the Jazz JsonValue to omit undefined properties. Frontend uses erasableSyntaxOnly, so define readonly fields explicitly instead of constructor parameter properties. Preserve response/error behavior. All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/newsletters.ts output/integrations/patchboard/apps/server/src/newsletters.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/newsletters.ts output/integrations/patchboard/apps/server/src/newsletters.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/newsletters.ts
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-newsletters.ts output/webui/src/features/newsfeed/api/jazz-newsletters.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-newsletters.ts output/webui/src/features/newsfeed/api/jazz-newsletters.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-newsletters.ts
