# Wave65 01-newsletter-schema
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior acceptance https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave64/acceptance.md
Original newsletter API https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/subscriptions.py
Add two server-only Jazz tables and deny both guest and private direct clients. Account/topic/issue original ID namespace, immutable reservation version, pending/ready/failed/deleted, content/sources/tracker/read state, receipts. No old DB import. Integrator alone generates bindings, additive migration, snapshots and compiled permission files with existing pinned Jazz CLI; no worker build or generation.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/schema.ts
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
