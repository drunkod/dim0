# #133 — Visibility contract source review

Original tests backend/test/unit/api/router/test_boards_visibility_router.py assert private nonmember 404, authenticated public nonmember read 200 with can_edit=False, explicit viewer read 200, member/owner PATCH visibility, and denied nonmember mutation. Current Jazz schema boards row has title, ownerId, titleVersion, titleOrigin, no visibility. checkAccess, canvasBoardRole and requirePrivateBoardAccess require owner/membership; private-board-routes canvas/board-context emits board_id and title only, while HarnessCanvas sets private in Jazz path. The current native board-loading route does not use boardVisibility as a server authorization source. First missing contract: authoritative private-default visibility metadata + owner-authorized versioned setting, then a specifically scoped authenticated native read admission path and media/doc/asset policy tests. Do not make public board equivalent to OAuth membership or automatically grant MCP access. This wave measures current private behavior for Owner, Viewer, Editor/member and signed-in nonmember and confirms absent mutation route on a fresh board. It does not enable public access. Owner-authorized product scope, schema and read-policy work remain open; historical public metadata import separate clean-start scope.

References:
https://github.com/drunkod/dim0/blob/1bf00bae/backend/test/unit/api/router/test_boards_visibility_router.py
https://github.com/drunkod/dim0/blob/1bf00bae/backend/topix/api/utils/security.py
https://github.com/drunkod/dim0/blob/73b323ab/integrations/patchboard/packages/jazz-schema/schema.ts
https://github.com/drunkod/dim0/blob/73b323ab/integrations/patchboard/apps/server/src/canvas-entity-service.ts
https://github.com/drunkod/dim0/blob/73b323ab/integrations/patchboard/apps/server/src/private-board-routes.ts
