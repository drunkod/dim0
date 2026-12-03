# Explicit canvas generation boundary (issues #48, #49; historical PR #56)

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
The current generation is bound to the initiating grant. Retrying its identical begin while active or its current terminal phase
is idempotent; a retired or terminal generation cannot begin again
inside the retry fence. Another grant cannot complete or cancel it. A revoked grant or 30-minute expiry releases an
abandoned barrier. When a terminal or abandoned slot is replaced, its ID
is retained in a durable, board-scoped retry fence for 24 hours from
replacement. Within that window, a delayed begin is rejected even if a
later generation has already finished. The current slot remains fenced
until replacement; expired retired IDs are pruned on a successful new begin.
Use a fresh generation UUID for each new run.

The board's authenticated REST snapshot carries the active flag and
coordination revision (not the grant identity or manifest). SQLite stores
the current coordination row and retired IDs (without manifests); Jazz remains
the entity authority.
The server brackets its Jazz snapshot read with that revision, repeating
the read if the boundary changed during it. A continuously changing
boundary conservatively holds the barrier. The frontend treats SSE as
an invalidation to fetch the coherent REST snapshot, with the existing
1.5-second polling fallback. Poll, SSE invalidation, post-write refresh
and access checks share one ordered path. Scope-local request sequence
and write-epoch fences reject responses superseded by a newer accepted
read or issued before a local write drain. A generation revision guard
also rejects older generation snapshots. Two ordinary reads may overlap;
a post-write refresh is not blocked by a held ordinary read. It pauses
automatic fit before applying a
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
boards retain the previous content-driven growth calculation (including
rotated cards and neighboring rows), with the editable/finite-height
guards retained.

## Rehearsal

From `integrations/patchboard`, run the separate native journeys:

- `pnpm test:native:canvas-generation` checks slow writes, incomplete manifest
  rejection, one final overview fit, responsive/manual camera persistence and
  deep-link precedence. Set `DIM0_CANVAS_LAYOUT_FIXTURE` to supply the optional
  original nine-card/five-link fixture; otherwise use the committed synthetic one.
- `pnpm test:native:canvas-containment` checks caption containment, rotated text
  insets and live/editor/SVG multiline parity at desktop and narrow widths.
- `pnpm test:native:canvas-caption-arrival` checks both caption arrival orders
  with delayed 700px iframe content, authorized resize and 12px minimum row
  separation, preservation of a title draft during a generation, and an
  independent authenticated Viewer that receives a held real partial REST
  response after the terminal response. While later reads are gated, the
  terminal cards and responsive overview must survive.

Append `--helium` on a Mac with installed Helium. Each journey produces
sanitized diagnostic evidence. The presentation-camera proof is tracked
separately in PR #171. Passing these focused journeys is not a claim of full
visual signoff: both themes, all caption types, typography and manual resize
handles still require acceptance where not covered.
