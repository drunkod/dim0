# Page current-slot Jazz schema proposal (L16M)

**Status:** proposal only, based on exact shared source commit `1e199fafb9bf9a594b3dcef41ab3d76b86d7e0cf`. This is a source contract for owner review. Do not copy it into the schema DSL or generate a schema until the consolidated owner document is accepted. No runtime, authority, authorization, route, migration, or activation is proposed.

## Existing source boundary

The checked-in `jazz.app.json` is generated output; its header says to edit the TypeScript source instead. It currently has `pageConfigIncarnationEvidence` (candidate observations), `pageConfigLifetimes` (lifecycle history), and receipt tables with request/fingerprint/version patterns. These existing records do not define a unique current Page slot or an immutable slot-transition chain. In particular, `pageConfigIncarnationEvidence` remains observation/history and MUST NOT become the current-slot authority.

## Minimal additive schema shape

Add two private server-side tables in the existing Jazz schema DSL, subject to owner approval:

### `pageCurrentSlots` — mutable current pointer

One row per exact slot scope, addressed by a deterministic row ID derived from a versioned domain separator and the normalized tuple:

`(authorityStoreId, boardId, configEntityId, slotRole)`

Proposed columns:

- `authorityStoreId: string`
- `boardId: uuid`
- `configEntityId: uuid` — the existing normalized Jazz Canvas config entity ID
- `slotRole: enum["page_config"]` — explicit role namespace; do not infer a role from a caller-selected table or ID
- `pageId: string` — addressed Page ID, retained for exact cross-check
- `locatorKind: enum["root", "layer"]`
- `layerId: string?` — required exactly for `layer`, absent for `root`
- `incarnationId: uuid`
- `lifetimeId: uuid`
- `version: int` — current Canvas version
- `transitionVersion: int` — monotonically increasing slot-transition sequence

The deterministic ID is the uniqueness boundary because the DSL indexes are lookup indexes, not uniqueness constraints. Every reader must recompute it from trusted resolved scope and fetch that exact row in the caller's Jazz transaction; it must not trust a caller-provided row ID or select a winner from matching rows. Validate all scope and locator fields against the resolved Page and exactly one active lifetime. A missing, malformed, conflicting, or mismatching pointer is unknown/unconfirmed.

### `pageCurrentSlotTransitions` — immutable transition receipt/history

One row per accepted transition, with a deterministic row ID derived from a separate versioned domain separator and the normalized scope plus operation `requestId`. A replay of the same request resolves to the same receipt ID.

Proposed columns:

- Same scope and explicit `slotRole` fields as `pageCurrentSlots`
- `actorId: uuid`, `requestId: string`, `fingerprint: string`
- `transitionVersion: int`
- `operation: enum["adopt", "retire", "restore"]`
- `predecessorPresent: boolean`
- `predecessorTransitionVersion: int?`, `predecessorFingerprint: string?`
- `predecessorIncarnationId: uuid?`, `predecessorLifetimeId: uuid?`
- `resultFingerprint: string`
- `resultIncarnationId: uuid?`, `resultLifetimeId: uuid?`
- `resultLocatorKind: enum["root", "layer"]?`, `resultLayerId: string?`
- `resultVersion: int?`

The receipt captures the exact predecessor and result (including explicit no-predecessor for first adoption or terminal no-current-slot result for retirement). It is append-only by contract; a retry with the same request and fingerprint returns the same receipt, while request reuse with a different fingerprint or stale predecessor conflicts. The current pointer and receipt must be staged atomically with the normal Page/lifetime mutation. Do not use the receipt to grant access or establish authorization.

## Scope normalization and validation

- Root and layer are explicit, distinct locator states. Normalize root to `locatorKind="root"` and no `layerId`; normalize a layer to `locatorKind="layer"` and its non-empty exact ID. Never collapse a missing or malformed locator to root.
- Normalize scope before deriving either row ID. Include store, board, config entity, and slot role in the stable pointer key; include request identity in the receipt key. Use separate versioned domain labels for pointer and receipt IDs.
- The scope and IDs come from the trusted owner transaction's resolved Board/Page state. Caller input may carry expected state and request identity, but cannot select the authority store, role, or row identity.
- Do not use candidate evidence, revision heads, birth receipts, or old snapshots to fill missing slot fields or auto-adopt legacy state.

## Safety gates

Both current-slot binding and transition policy remain deny-by-default. Legacy rows remain unknown; no backfill or automatic minting. Ordinary edits preserve the existing slot identity and do not create transition receipts. Explicit organizer adoption, retirement, and restore require an existing authenticated owner mutation path that can validate the exact predecessor and stage Page/lifetime/pointer/receipt changes in one Jazz transaction. If that path is not proven, keep the operation unavailable and both policies denying. This proposal adds no authority, route, auth behavior, schema generation, or migration.
