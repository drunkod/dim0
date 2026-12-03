# Wave 43 - #57 Eight unpaired MCP registrations

Issue: https://github.com/drunkod/dim0/issues/57

Pinned source: c0d32f51f4922423d0f6b19de36159467a9c979d. Proposed change; see final central acceptance record for executed results.

## Eight private MCP registrations without an explicit native model peer
Wave42 source inventory: 24 direct board pairs, four conditional typed-data pairs. Source registrations are not full live deployment parity.

| Private MCP | Authority / native equivalent | Classification |
|---|---|---|
| list_boards | describeCanvasBoard; native describeJazzBoard and authenticated catalogue | Scoped discovery equivalent; single-board OAuth grant, no broad enumeration. |
| read_board | board-service readBoard compatibility collection | Not canonical canvas entity read. Native list_canvas_entities/get_canvas_entity use CanvasEntity. Explicit compatibility/retirement decision. |
| create_note | board-service createMcpNote compatibility collection | Not typed canvas creation; native write_note calls createTypedCanvasNote. Preserve compatibility until explicitly migrated or retired. |
| get_board_title | readBoardTitle; getJazzBoardTitle and JazzBoardBreadcrumb | Native manual equivalent; boardTitleProof and unit tests. No direct model peer. |
| rename_board_title | renameBoardTitle; renameJazzBoardTitle breadcrumb and auto-label | Same title service/CAS receipt; manual equivalent; explicit model tool decision. |
| create_canvas_entity | createCanvasEntity; createJazzCanvasEntity via useJazzCanvasSync and createJazzPageProvider | Same native UI authority; typed write_note, write_canvas_artifact, link_notes only bounded types, arbitrary raw model authoring partial. |
| update_canvas_entity | updateCanvasEntity; updateJazzCanvasEntity via useJazzCanvasSync and updateJazzSheetIcon | Native manual equivalent; typed patches/formats narrower; full replacement CAS not same receipt contract as typed patch. |
| canvas_generation | changeCanvasGeneration in private-auth DB; native generation/fit controller | Coordination protocol, not separate Jazz board content; prior generation/layout/presentation proof, no identical native model registration. |

## Reverse direction
- Native title/icon/resize/position and page creation use Jazz routes; typed format_canvas_entity, edit_note, write_note, move_canvas_entities and raw MCP cover portions, not all UI affordances. #116 off-scene Sheet ancestry/subtree own proof.
- web_search/fetch/preview_link conditional configured provider + confirmation, no private MCP peer; external client-owned web is potential exclusion not approved one, no live key.
- Client-local camera/selection/presentation, account preferences, sharing/consent, local promotion are not identical model operations. Camera local by design; account/consent require separate scope review.
- Local same-ID move gesture absent; #112 fixture covers durable op storage path. #131 grouped restore bounded; neither closes #57.
- Memory CRUD, code interpreter, legacy arbitrary HTML/code authoring remain gaps/unclassified at argument level. Full live-model cross-interface proof remains provider-blocked.

## Source and prior evidence
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/integrations/patchboard/apps/server/src/private-mcp.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/integrations/patchboard/apps/server/src/board-service.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/integrations/patchboard/apps/server/src/board-title.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/integrations/patchboard/apps/server/src/canvas-generation.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/integrations/patchboard/apps/server/src/private-board-routes.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/webui/src/features/board/jazz/jazz-board-title.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/webui/src/features/board/jazz/jazz-canvas-api.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/webui/src/features/board/jazz/use-jazz-canvas-sync.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/webui/src/features/board/providers/jazz-page-provider.ts
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/webui/src/features/board/components/breadcrumb/jazz-board-breadcrumb.tsx
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/integrations/patchboard/apps/web/test/helpers/native-assistant-proof.mjs
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/integrations/patchboard/apps/web/test/helpers/canvas-layout-geometry-proof.mjs
- https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/integrations/patchboard/apps/web/test/helpers/note-revision-proof.mjs

Prior evidence: [Wave42 parity matrix](https://github.com/drunkod/dim0/blob/c0d32f51f4922423d0f6b19de36159467a9c979d/docs/migration/wave42/57.md). Source tracing, not a new live provider execution.
