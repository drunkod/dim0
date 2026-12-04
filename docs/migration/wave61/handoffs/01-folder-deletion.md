# Wave 61 01-folder-deletion
Issue https://github.com/drunkod/dim0/issues/131
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
Retain eligible empty root folder only through existing explicit single-entity deletion transaction after existing parent and incident guards. Pass explicit final boolean; no new API field, no change to physical deletion for unsupported structures. See https://github.com/drunkod/dim0/blob/4ee62e6d/docs/migration/wave60/handoffs/08-revision-gap-review.md .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/canvas-entity-service.ts output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/canvas-entity-service.ts
