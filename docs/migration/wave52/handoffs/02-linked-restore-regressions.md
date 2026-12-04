# Wave 52 linked-restore-regressions
Issue https://github.com/drunkod/dim0/issues/131
Pinned base https://github.com/drunkod/dim0/commit/73b323ab152663b9cb5259f3bc95a7cccd117b7d
References:
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/webui/src/features/agent/jazz/board-tools.test.ts
https://github.com/drunkod/dim0/blob/73b323ab152663b9cb5259f3bc95a7cccd117b7d/integrations/patchboard/apps/server/src/canvas-note-revisions.ts

Use real Jazz server SQLite fixtures: success/restart/exact receipt, peer edit/delete, extra link/stale link/wrong link, Viewer rejection, hidden IDs unavailable and no partial writes across entities+history+receipts. Existing ordinary/grouped tests unchanged. Extend existing hosted note-revision journey (no extra matrix entry) with actual MCP deletion/restore and independent Viewer read of original note+connector IDs/versions/refs, unchanged peer and exact HTTP replay. Native unit proves denial zero fetch, strict nested schema and exact approved body. No provider mock used for Jazz persistence.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs cc932ea927e07f8249eb4a7b92ac75f205644093316a5485ec30792edfe0f9b0
integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs 2f0dff16d04e2d437811027c441e91bd429bce8df1494e83cec5849e154cbe7a
webui/src/features/agent/jazz/board-tools.test.ts 9f0ae2da27c304d4e3704cd90fc1eb6ec2dfb78bf24b68f83073bcb3f6a16a93

/bin/mkdir -p "output/integrations/patchboard/apps/server/test"
/bin/cp "expected/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs" "output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs" "output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs"
/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs"
/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/board-tools.test.ts" "output/webui/src/features/agent/jazz/board-tools.test.ts"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/board-tools.test.ts" "output/webui/src/features/agent/jazz/board-tools.test.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/board-tools.test.ts"
