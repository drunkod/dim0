# Page current-slot and transition contract (L14W)

**Status:** source contract only. This document proposes no schema change, runtime behavior, authorization, or activation. It is based on exact source at `4da18d906d2000eb8763e0d49997e71d86dac69c`.

## Observed source constraints

- `integrations/patchboard/packages/jazz-schema/jazz.app.json` declares `pageConfigIncarnationEvidence` with scope columns `authorityStoreId`, `boardId`, `configEntityId`, plus `pageId`, `incarnationId`, `lifetimeId`, locator, observed `version`, `provenanceVersion`, and statuses. Its indexes are non-unique lookup indexes; they do not establish a unique current row.
- The same schema declares `pageConfigLifetimes`, indexed by `boardId, configEntityId`. `personal-page-binding.ts::readResolvedLifetime` deliberately reads retired rows and requires exactly one active lifetime with no reused lifetime ID. Multiple retired rows are normal history.
- `personal-page-lifetime-birth.ts::stageBirth` stages the Canvas entity and lifetime in the caller's `Db.serializableTransaction`; its receipt-aware variant stages the matching `canvasBatchReceipts` row in that same transaction.
- `personal-page-lifecycle-evidence.ts::readPageLifecycleEvidenceInTransaction` reads current Canvas entity, all lifetime rows, revision head, and optional historical first-birth receipt in one borrowed Jazz transaction. It intentionally reports continuity as unproven.
- `personal-page-incarnation-provenance.ts` defines only candidate observation and an unimplemented borrowed transaction reader port. Candidate rows are not authority.

## Proposed invariant: one durable current slot per Page scope

Use the existing Jazz row identity as the uniqueness boundary. Derive a stable slot row ID from a versioned domain label and the exact tuple `(authorityStoreId, boardId, configEntityId)`. The original `pageId` remains the externally addressed Canvas ID; `configEntityId = jazzCanvasStorageId(pageId)` remains the sidecar ID. Root and layer Pages remain distinct through `configEntityId` and the stored locator; a locator must be explicit `root` or `layer(layerId)`, never inferred from a missing field.

The row at that stable ID is the sole current-slot witness. It binds the scope to exactly one `incarnationId`, `lifetimeId`, locator, Canvas version, and provenance version. Readers fetch that exact row by ID inside the caller-owned Jazz read transaction and validate every field against the resolved current Page and the single active lifetime. Zero, malformed, mismatched, or non-current slot evidence is unknown/unconfirmed. Never select a winner by sorting or taking the largest `provenanceVersion`, and never treat a candidate or receipt as authorization.

Do not use the stable slot row as the history log. Preserve retired rows in `pageConfigLifetimes`. The physical Jazz row `id` and logical `lifetimeId` are distinct fields and may differ on legacy rows: the existing retirement path updates the resolved physical row ID, while binding uses the logical lifetime ID. See `page-incarnation-evidence-migration.test.mjs` (distinct IDs in the legacy fixture). Retired lifetime rows alone do not retain historical incarnation, locator, or provenance versions. On each accepted transition the slot points atomically to the new lifetime/incarnation, and the retired lifetime row remains inactive. If exact retry or unknown-commit reconciliation by request ID is advertised, the transition must commit an immutable, operation/request-bound receipt recording the exact prior and resulting transition state in the same transaction. An exact replay reports only that historical outcome, even after the slot changes, and performs no new mutation. A missing receipt or failed response on its own does not prove rollback.

## Permitted transition boundary

Only an explicitly invoked authenticated organizer action may adopt a legacy Page or establish a rebirth after terminal retirement. Its existing ordinary owner mutation transaction must:

1. resolve and validate the exact current Board/Page scope and actor under that transaction;
2. require the organizer's explicit adoption/rebirth intent and exact expected prior slot state (including explicit “no slot” for legacy adoption);
3. stage the ordinary Page/lifetime mutation and current-slot replacement in the same `serializableTransaction`, including an immutable transition receipt whenever exact retry or unknown-commit reconciliation by request ID is advertised;
4. preserve all retired lifetime rows and reject stale/conflicting prior-slot expectations; and
5. return only the existing typed public result needed by the caller, with no private evidence row exposed.

A normal Page edit keeps the same slot, incarnation, lifetime, and locator; it may advance only the observed Canvas version through its normal owner transaction. It cannot create continuity evidence, adopt unknown legacy state, change the locator's provenance, or revive a retired lifetime. Delete/retirement must atomically retire the active lifetime and current slot (or mark the slot retired with a terminal receipt); restore/recreate is a new explicit organizer transition with a fresh incarnation and lifetime. If the ordinary owner transaction cannot stage all required rows atomically, the transition is unavailable and evidence remains unconfirmed.

## Legacy and review rules

Existing Pages without a valid slot are `unknown`, including Pages with one active lifetime, revision heads, or historical birth receipts. Do not backfill, infer continuity from immutable history, or automatically mint a slot. Explicit adoption creates the first slot and a new witnessed incarnation only after the organizer accepts the currently resolved exact root/layer location.

A valid slot plus a valid active lifetime establishes the current identity only within the same trusted Jazz snapshot; it does not grant access or replace Board membership/authorization checks. Historical rows remain readable for audit and retirement, while only the stable slot ID participates in current-slot selection. This is a contract proposal, not proof that existing transaction entry points already implement adoption or retirement.
