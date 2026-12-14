# Historical membership preflight — #110 (synthetic, no import)

Base: 36081dbe808b05fa7655e3419fc08d0b04a5f3dc.
[Issue #110](https://github.com/drunkod/dim0/issues/110);
[original SQL schema](https://github.com/drunkod/dim0/blob/36081dbe808b05fa7655e3419fc08d0b04a5f3dc/build/schema.sql);
[original role check](https://github.com/drunkod/dim0/blob/36081dbe808b05fa7655e3419fc08d0b04a5f3dc/backend/topix/api/utils/security.py);
[Jazz parity matrix](https://github.com/drunkod/dim0/blob/36081dbe808b05fa7655e3419fc08d0b04a5f3dc/docs/migration/02-JAZZ-PARITY-MATRIX.md).
The existing legacy-note importer is a separate shapes/mcpRequests copy contract, not original graph_user import.

The new offline read-only planner accepts a narrowly bounded, synthetic projection of one active private non-readonly graph, its graph_user rows and minimal users(id,uid). A separately reviewed, explicitly supplied one-to-one mapping binds both source numeric user ID and immutable source UID to the intended Jazz account UUID. There is no email/name matching, authentication migration, credential access, automatic owner choice or grant. Source membership IDs, original role and creation timestamp text are retained in the plan as provenance. A compact UUID board UID maps to its canonical dashed UUID; other board IDs need a separately reviewed mapping and are not accepted here.

Exactly one Owner maps to boards.ownerId; no owner membership row is synthesized. Source member maps to editor, viewer remains viewer. Existing target rows are matched by exact account and exact role; their IDs and roleVersion are preserved. Missing rows receive deterministic proposed IDs, never writes. A deleted target, wrong owner/visibility, unexpected member, mismatched role, duplicate identity, missing mapping or ID collision fails closed. Repeated preflight against the same source and target snapshot produces the same sorted plan and SHA-256. A caller must use an authorized frozen source snapshot and consistent target read transaction; this function is not apply authorization or a concurrent import lock.

Only the synthetic regression is authorized here. No historical production export has been supplied or opened. No new HTTP/MCP endpoint, CLI apply, schema, permission, auth linkage, public/readonly/deleted-board handling, or invitation/revocation migration. Real source export and reviewed account mapping, full domain reconciliation, writer fencing and independent native/MCP readback remain release gates. The synthetic fixture deliberately uses real Jazz target reads, never a legacy business-data connection. Do not treat this proof as historical import or close #110.

## Rehearse one frozen slice without a database

From `integrations/patchboard/apps/server`, with the workspace dependencies installed:

```sh
node --import tsx --test test/historical-membership-check.test.mjs
node --import tsx scripts/historical-membership-check.mjs plan slice.json
node --import tsx scripts/historical-membership-check.mjs verify slice.json review.json
```

Use a synthetic slice, or a separately authorized, frozen, de-identified sample only. Do not fetch production rows. Both inputs are UTF-8 JSON. Objects are strict: no extra fields or empty arrays. The one-board slice is:

| Key | Shape |
|---|---|
| graph | `{id,uid,visibility:"private",readonly:false,deleted_at:null}`; uid is 32 hexadecimal characters or a dashed UUID. |
| users | 1–500 unique `{id,uid}` pairs, uid is a stable nonempty string up to 128 characters. |
| graph_user | 1–500 `{id,graph_id,user_id,role,created_at}`; same graph, one row per user, exactly one owner, remaining roles member or viewer. Preserve the source creation text (1–64 characters). |
| mapping | 1–500 `{sourceUserId,sourceUserUid,targetAccountId}`; each exact source pair once, each target UUID once. Supply an independently reviewed identity mapping, not guesses. |

All source numeric IDs are integers from 1 to 2147483647. Exclude names, emails, credentials, board content and unneeded columns. The checker cannot determine whether IDs have been de-identified. Keep inputs outside the repository.

`plan` reports only target role counts and hashes. For `verify`, supply a separate independently reviewed object `{version:1,boardId,exportDigest,reviewedPlanHash}`: canonical dashed board UUID, SHA-256 of exact input bytes (including whitespace) and SHA-256 of the reviewed empty-target plan, both lowercase hex. A matching envelope is a consistency check, **not** authentication or permission to apply. Exit 0 means the chosen rehearsal passed, 1 means rejection, 2 means invalid invocation.

The target is always synthetic and empty. There is no apply mode. Never reuse this plan for an existing target: obtain a fresh consistent target read and separate approval. This check does not exercise writer exclusion, actual grants, provenance writes, rerun receipts, rollback or any other domain.

## Operator handoff for a representative sample

1. An authorized custodian supplies a single frozen, de-identified slice in approved storage, never chat or Git. Record source revision, freeze time, and permission for an offline read-only rehearsal separately. Use consistent substitute IDs across graph, users, and memberships; prefer one owner, one member and one viewer. Exclude credentials, content, invitation links and any real identity data. Do not include revoked grants as active memberships. Export strict UTF-8 JSON with no duplicate keys.
2. An independent reviewer checks every ID + UID mapping to a distinct disposable account and checks the expected role projection. Then they supply the separate v1 review with the canonical board ID, the digest of the exact approved bytes and the reviewed plan hash. Do not generate the review solely from an unreviewed planning invocation.
3. Run only the offline plan and verify commands above. Report exact code revision and redacted result. Stop if the sample or independent review is missing, if either hash changes, or after a successful rehearsal. Never treat its exit 0 as approval to touch an existing target.

A replacement grant can retain its account, role and roleVersion while receiving a new ID. The synthetic Jazz/SQLite restart regression proves that an old review for that target is rejected as `PLAN_CHANGED`, even when empty-target CLI verification still succeeds. Run it from the server directory with `node --import tsx --test test/historical-membership-regrant.test.mjs`. Real migration, target approval, write fencing, rollback and independent readback remain out of scope.
