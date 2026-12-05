# Wave 105 correction 11
Base 9ccb9a048da2760779465cf68e7ca8d5abdb7867; exact prior integrated inputs in manifests worker-04 and worker-09.
Issues: https://github.com/drunkod/dim0/issues/113 and https://github.com/drunkod/dim0/issues/131.
Architect diagnosed 42 test-only failures: replayOfflineMarkdown returns synced=true if ANY earlier entry was acknowledged in a pass, not only when the queue drains. Correct only the three new test expectations and retain exact queue/receipt/canonical assertions. Add missing CanvasInvalid import in new server test. No production changes. The complete final bytes are already authored. Execute these literal copies in isolated output:
cp /Users/test/work/wave105-7oskhp6w/worker-11/expected/webui/src/features/board/jazz/jazz-offline-folder-geometry.test.ts webui/src/features/board/jazz/jazz-offline-folder-geometry.test.ts
cp /Users/test/work/wave105-7oskhp6w/worker-11/expected/integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs integrations/patchboard/apps/server/test/canvas-note-revisions.test.mjs
Stop after copying. No builds, tests, other commands, exploration, other writes, dependencies, agents, commits, pushes or merges. Do not modify expected files. If a copy fails, report exact failure and stop.
