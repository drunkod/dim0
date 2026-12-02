# Jazz saved-note revision restoration (first slice)

The authenticated POST `/patchboard-private/api/canvas/restore-latest` accepts
`board_id`, `entity_id`, `expected_version`, and `request_id`. It restores the
latest unconsumed saved snapshot atomically under current editor access,
returning `{entity, replayed}`. The resulting version advances monotonically.
Use the same request ID and version for a retry of an uncertain commit; stale
versions return 409 and no available snapshot returns 404.

For a recoverable ordinary note, delete version N creates a logical tombstone
at version N+1. The tombstone remains invisible to live canvas queries,
subscriptions, search, ordinary entity reads and direct client permissions.
Restore at expected version N+1 uses the existing Jazz row, not a second insert
under a deleted UUID (Jazz rejects that insert). The complete saved note
payload, including its original Dim0 ID, is recovered. A generic same-board
recreate of that ID starts a fresh incarnation at a higher version and discards
the old revision history. Foreign-board ID reuse is denied.

The server journals pre-mutation snapshots in the same transaction as updates,
Markdown patches, batch operations, reparent operations and deletion, retaining
at most twenty revisions. Incompatible type, layer or grouping transitions
fence prior history. The first slice covers ordinary ungrouped shape/text notes;
folders, links, nested Sheets, documents, applets, mini-apps and other stateful
or multi-entity nodes are not restored by this API. Existing links still block
node deletion. Historical revisions from the old database and physically
deleted historical rows need an explicit migration. No visible toolbar was
added. Full acceptance, including independently authorized HTTP/MCP readback,
remains required before closing #131.
