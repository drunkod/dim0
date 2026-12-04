# Wave 59 04-two-connector-mcp-proof
Issue: https://github.com/drunkod/dim0/issues/131
Pinned source: https://github.com/drunkod/dim0/tree/140a59ef7930e9cd750c98727f3d465b2162c767
Extend the existing note-revision hosted journey, no new production change or CI matrix job. Use existing real OAuth writer and independent Viewer read client. Create disposable ordinary note, two distinct peers and exact connectors; reject stale second version without mutation; approve complete set; observe all three absent; restore via MCP, exact MCP and HTTP replay, original IDs/payloads v3 and unchanged peers; competing second endpoint rejects all partial restoration. Keep all existing v1 and grouped cases. Source: https://github.com/drunkod/dim0/blob/140a59ef/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs . Issue prior evidence: https://github.com/drunkod/dim0/issues/131#issuecomment-7404452339 .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs output/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs output/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs
