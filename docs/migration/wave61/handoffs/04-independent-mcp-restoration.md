# Wave 61 04-independent-mcp-restoration
Issue https://github.com/drunkod/dim0/issues/131
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
One combined hosted/browser journey with worker 06 helper. Real writer and independent Viewer OAuth/MCP, actual folder create/delete/restore, nonempty guard, stale and Viewer refusal, exact MCP+HTTP replay, unchanged peer, empty child inventory and native folder reload. No new UI. Use prior note-revision-proof and folder-lifecycle-proof patterns; all existing jobs retained.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/empty-folder-revision-proof.mjs output/integrations/patchboard/apps/web/test/helpers/empty-folder-revision-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/empty-folder-revision-proof.mjs output/integrations/patchboard/apps/web/test/helpers/empty-folder-revision-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/empty-folder-revision-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/.github/workflows
/bin/cp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/cmp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/shasum -a 256 output/.github/workflows/patchboard-jazz.yml
