# Wave 73 / 03-nested-folder-regression
Issue: https://github.com/drunkod/dim0/issues/131
Prior root-folder contract: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md
Local baseline a472015fc8b2c21f5e9bce05aa1b5ab14424322e.
Add four real Jazz tests in the existing registered revision suite. A nonempty nested folder is not deleted. Empty child tombstone and parent anchor are durable; restart restores same ID/payload except version with independent Viewer read and replay. Edited/recreated parent and full child layer fail atomically. Unrelated root folder preserved. No production data or external services.
All source bytes are architect-authored. Copy only the listed files to output. Do not design, edit, build, test, commit, push or access external services. Stop on any mismatch. Run only these commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs
