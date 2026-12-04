# Wave 61 03-real-jazz-regression
Issue https://github.com/drunkod/dim0/issues/131
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
Extend existing real-store service test. Demonstrate fresh empty-folder deletion at base is not retained, then same fixture passes with the authored changes. Cover nonempty rejection, stale/Viewer, restart, exact replay, recreate, dangling reference refusal and layer capacity, full state equality on refusal. Seed malformed surviving references only in disposable test store; normal API refuses those.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs
