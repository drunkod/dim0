# Page current-slot and transition contract (L14W)

**Status:** source contract only. This document proposes no schema change, runtime behavior, authorization, or activation. It is based on exact source at `4da18d906d2000eb8763e0d49997e71d86dac69c`.

## Observed source constraints

- `integrations/patchboard/packages/jazz-schema/jazz.app.json` declares `pageConfigIncarnationEvidence` with scope columns `authorityStoreId`, `boardId`, `configEntityId`, plus `pageId`, `incarnationId`, `lifetimeId`, locator, observed `version`, `provenanceVersion`, and statuses. Its indexes are non-unique lookup indexes; they do not establish a unique current row. A future schema must constrain the recognized slot role and its deterministic scoped key so at most one current-slot row can exist per normalized store/Board/config scope, while allowing distinct store, Board, and config scopes. It must preserve retired lifetime history separately, encode root versus layer explicitly, and define malformed/legacy rows as unrecognized without auto-adoption.
- The same schema declares `pageConfigLifetimes`, indexed by `boardId, configEntityId`. `personal-page-binding.ts::readResolvedLifetime` deliberately reads retired rows and requires exactly one active lifetime with no reused lifetime ID. Multiple retired rows are normal history.
- `personal-page-lifetime-birth.ts::stageBirth` stages the Canvas entity and lifetime in the caller's `Db.serializableTransaction`; its receipt-aware variant stages the matching `canvasBatchReceipts` row in that same transaction.
- `personal-page-lifecycle-evidence.ts::readPageLifecycleEvidenceInTransaction` reads current Canvas entity, all lifetime rows, revision head, and optional historical first-birth receipt in one borrowed Jazz transaction. It intentionally reports continuity as unproven.
- `personal-page-incarnation-provenance.ts` defines only candidate observation and an unimplemented borrowed transaction reader port. Candidate rows are not authority.

## Proposed invariant: one durable current slot per Page scope

Recognize exactly one role in a versioned key domain: `page-current-slot:v1`. Its deterministic row key is derived only from that domain and the normalized tuple `(authorityStoreId, boardId, configEntityId)`, using an unambiguous length-prefixed or canonical tuple encoding before hashing; do not concatenate delimiter-ambiguous strings. Normalize each component according to the existing identifier contract (validated non-empty opaque IDs, exact case-preserving bytes, no trimming/coercion), and reject non-canonical inputs before key derivation. `authorityStoreId` must identify the Jazz store that owns the transaction, `boardId` the canonical resolved Board, and `configEntityId` the canonical config entity ID derived from the resolved Page. Caller-supplied values are expectations to compare, never the source of scope authority. The original `pageId` remains the externally addressed Canvas ID; `configEntityId = jazzCanvasStorageId(pageId)` remains the sidecar ID. The slot role is distinct from lifetime/history and request/receipt roles.

Root and layer scope must be explicit in both the resolved locator and row fields: root is `(locatorKind="root", layerId=null)`; layer is `(locatorKind="layer", layerId=<validated canonical non-empty ID>)`. Missing, contradictory, or malformed locator fields are unknown. Root-vs-layer is not inferred from a missing `layerId` or from a caller-selected Page ID. The deterministic scope key uses `configEntityId`; locator is a bound value validated against the resolved current Page, so conflicting rows with a different locator under the same Board/config scope remain detectable.

The row at that stable ID is the only row eligible to witness current identity, but it is not sufficient by itself to establish an unambiguous scope. In the caller-owned Jazz read transaction, inspect the complete evidence set matching the trusted `(authorityStoreId, boardId, configEntityId)` scope, including rows with alternate IDs and all statuses. Require exactly one row in the recognized current-slot role/domain and require it to be at the derived ID; any duplicate, alternate-ID row, malformed row attributable to the scope, or conflicting root/layer locator makes the scope ambiguous/unconfirmed. Then validate every slot field against the resolved current Page and the single active lifetime. Ignore rows from other trusted stores, Boards, or config IDs. Never select a winner by sorting, exact row ID alone, caller-provided identity, or largest `provenanceVersion`; never treat a candidate or receipt as authorization.

Do not use the stable slot row as the history log. Preserve retired history in the existing `pageConfigLifetimes` rows, whose durable Jazz row IDs are the lifetime IDs. On each accepted transition, the slot is replaced atomically to point at the new lifetime/incarnation; the retired lifetime row remains inactive. If an immutable transition receipt is needed for retry/unknown-commit resolution, use the existing receipt pattern and an operation/request identity, recording the prior and resulting slot identities; it must commit in the same transaction. Do not infer the result from a failed response alone.

## Permitted transition boundary

Only an explicitly invoked authenticated organizer action may adopt a legacy Page or establish a rebirth after terminal retirement. Its existing ordinary owner mutation transaction must:

1. resolve and validate the exact current Board/Page scope and actor under that transaction;
2. require the organizer's explicit adoption/rebirth intent and exact expected prior slot state (including explicit “no slot” for legacy adoption);
3. stage the ordinary Page/lifetime mutation and the current-slot replacement, plus any idempotency receipt, in the same `serializableTransaction`;
4. preserve all retired lifetime rows and reject stale/conflicting prior-slot expectations; and
5. return only the existing typed public result needed by the caller, with no private evidence row exposed.

A normal Page edit keeps the same slot, incarnation, lifetime, and locator; it may advance only the observed Canvas version through its normal owner transaction. It cannot create continuity evidence, adopt unknown legacy state, change the locator's provenance, or revive a retired lifetime. Delete/retirement must atomically retire the active lifetime and current slot (or mark the slot retired with a terminal receipt); restore/recreate is a new explicit organizer transition with a fresh incarnation and lifetime. If the ordinary owner transaction cannot stage all required rows atomically, the transition is unavailable and evidence remains unconfirmed.

## Legacy and review rules

Existing Pages without a valid slot are `unknown`, including Pages with one active lifetime, revision heads, or historical birth receipts. Do not backfill, infer continuity from immutable history, or automatically mint a slot. Explicit adoption creates the first slot and a new witnessed incarnation only after the organizer accepts the currently resolved exact root/layer location.

A valid slot plus a valid active lifetime establishes the current identity only within the same trusted Jazz snapshot; it does not grant access or replace Board membership/authorization checks. Historical rows remain readable for audit and retirement, while only the stable slot ID participates in current-slot selection. This is a contract proposal, not proof that existing transaction entry points already implement adoption or retirement.

## Release gate for current-slot transition receipts

This contract does not create a receipt type or activate a writer. Before any current-slot transition is releasable, source review must identify the actual ordinary authenticated owner mutation entry point and prove it can resolve trusted store/Board/Page scope, validate actor and expected prior state, and atomically stage the Page/lifetime change, deterministic slot replacement, and an idempotent transition receipt in one transaction. Receipt identity must be request/operation scoped; replay of the same request returns the same committed result, while a reused request ID with different scope or transition is rejected. Unknown commit outcomes must be resolved from the receipt in the same store. If any boundary or atomic staging is absent, keep the transition unavailable and report evidence unconfirmed. This is a release gate, not authority to add routes, grants, schema, or runtime behavior.
