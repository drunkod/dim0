# Explicit canvas generation boundary (PR #56)

For a multi-entity MCP-generated layout, the writer should choose a fresh UUID
for the run and preallocate the UUIDs of its intended nodes and links.

1. Call `canvas_generation` with `board_id`, `generation_id`,
   `phase: "begin"`, and `entity_ids` (1-500 unique IDs).
2. Await each ordinary `create_canvas_entity` call. Create endpoint nodes
   before their links. The existing entity mutation and version rules apply.
3. After successful writes, call `canvas_generation` with the same board
   and generation ID and `phase: "complete"` (no manifest parameter).
   Completion rejects a missing manifest entity.
4. If abandoning the run, call `phase: "cancel"`. Cancellation is not
   rollback; already committed entities remain in Jazz.

The boundary uses the existing write-scope, board-membership and grant
admission/lease checks. Only one generation may be active on a board.
The current generation is bound to the initiating grant. Retrying its
identical begin or terminal phase is idempotent; another grant cannot
complete or cancel it. A revoked grant or 30-minute expiry releases an
abandoned barrier. Use a fresh generation UUID for each new run.

The board's authenticated REST snapshot carries the active flag and
coordination revision (not the grant identity or manifest). SQLite stores
only the bounded coordination row; Jazz remains the entity authority.
The server brackets its Jazz snapshot read with that revision, repeating
the read if the boundary changed during it. A continuously changing
boundary conservatively holds the barrier. The frontend treats SSE as
an invalidation to fetch the coherent REST snapshot, with the existing
1.5-second polling fallback. It pauses automatic fit before applying a
partial generation snapshot and releases it after applying the terminal
snapshot. A user who takes manual camera control or enters editing is
not moved by the terminal signal. Explicit Fit board is still available.

Older MCP clients that do not bracket multiple writes still work with
the existing short quiet-period fit. They cannot promise one fit per
logical generation without the new explicit boundary. Re-discover the
MCP tool inventory before testing an installed client. A cancel/expiry
can fit the partial committed board; it is not successful completion.

Jazz-backed mini-app cards preserve their authored shared rectangle
and scroll overflowing iframe content. No iframe measurement writes
a collaborative card's geometry, including before a neighboring row
arrives. Deliberate user resizes remain authoritative. Local/legacy
boards retain the previous content-driven growth behavior.

## Rehearsal

From `integrations/patchboard`, run `pnpm test:native:canvas-layout`.
Use `--helium` on a Mac with the installed Helium browser. The journey
records all distinct camera transforms throughout slow writes, rejects
early completion, checks a single final fit, editing during a second
generation, both caption arrival orders with a 700px iframe, 12px
minimum row separation, and overview/manual presentation restore across
resize and reload. The committed fixtures use synthetic mini-app content;
the optional local original nine-card fixture can be passed via
`DIM0_CANVAS_LAYOUT_FIXTURE`.
