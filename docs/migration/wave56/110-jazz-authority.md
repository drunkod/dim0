# #110 — fresh-board authority trace (narrow clean-start scope)

Source inspection pinned to 01411667; CodeGraph symbols verified against current files.

| Step | Authority |
|---|---|
| Fresh board/typed note create | private-board-routes.ts, canvas/write-note -> createTypedCanvasNote -> Jazz canvasEntities |
| Attached global search | jazzBoardTools -> searchJazzCanvasNotes -> private canvas/search -> searchCanvasNotes -> Jazz query scoped by boardId |
| Read selected note | getJazzCanvasEntity -> private canvas/entity -> getCanvasEntity |
| Edit | edit_note -> patchJazzCanvasMarkdown -> private canvas/patch -> patchCanvasMarkdown, version/receipt in Jazz |
| Hydrate after reload | HarnessCanvas -> useJazzCanvasSync -> loadJazzCanvas; private snapshot/stream from Jazz |
| External read | private-mcp.ts -> getCanvasEntity/searchCanvasNotes; shared Jazz business service |

[Browser routes](https://github.com/drunkod/dim0/blob/01411667/integrations/patchboard/apps/server/src/private-board-routes.ts); [MCP tools](https://github.com/drunkod/dim0/blob/01411667/integrations/patchboard/apps/server/src/private-mcp.ts); [HarnessCanvas](https://github.com/drunkod/dim0/blob/01411667/webui/src/features/board/harness/canvas/harness-canvas.tsx); [MVP launcher](https://github.com/drunkod/dim0/blob/01411667/scripts/run-jazz-mvp-local.sh).

The Jazz flag excludes legacy useWsCollab/useBoardSyncV2, legacy hydration and local document index on the online board route. BoardView excludes legacy assistant and transcript seeding. The MVP launcher runs private-demo.ts and Jazz-flagged frontend; not the original Python/Postgres/Qdrant/Redis deployment. Better Auth SQLite is account/session/grant control-plane storage, not a second board business-data store. IndexedDB note outbox and downloaded replicas are intentional local drafts/cache; normal online Jazz hydration is authoritative. Legacy non-Jazz/local modes intentionally remain. This is a bounded trace of the fresh note workflow, not an audit of every original REST call, account, billing, newsfeed, asset or migration domain.

Wave 56 proof will use the actual typed create, search, patch, native reload hydration and independent OAuth MCP read. Record evidence only after the test passes. Historical original database import remains outside the user-approved clean-start MVP, not implemented. Do not close #110 on this narrow audit alone.
