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
