# Wave 71 - local acceptance and delivery handoff

Baseline: `8f166fcf7def8a54b53fd064f7f3dc15d6155ea8`. The separate migration correction `b591069652bea300be3241ed78fadba0a2c1c583` remains independently publishable. No remote mutation, merge, push, live billing, real account deletion, security configuration or permission-setting change was performed.

## Implementation specifications

The architect resolved each implementation against the pinned source and supplied exact files. See [handoffs](handoffs/), [verified output hashes](evidence/verified-workers.json), [final source manifest](evidence/final-source-manifest.json) and [qualification](evidence/qualification-summary.json). The original ten jobs ran in parallel using Codex `gpt-6-luna` / `low`; the delivery-only executor 01 returned without copying despite exit zero, and 11 repeated that exact-copy task. The first cross-process test selected a missing-receipt lease because title fingerprint alone omits the request ID. Packet 12 corrected the fixture to select receipt ID, request ID and fingerprint together, preserving the original acceptance checks. Final totals: 12 launches, 11 verified outputs packets, 26 output files, 25 distinct paths. No executor designed features or committed changes.

## #130 - shared paid node quotas

[Issue](https://github.com/drunkod/dim0/issues/130); [original registry](https://github.com/drunkod/dim0/blob/c8223e22/webui/src/features/board/lib/board-limit.ts); [previous document quota baseline](../wave70/acceptance.md).

The shared schema helper classifies document payloads and canonical note styles. Applets and legacy mini-apps each independently cap at 10/20/100; code sandboxes cap at 30/60/300; Free/Basic/Plus respectively. OSS has no paid cap. The existing per-board allocation version serializes creation, including style conversion into a capped type, with live counts across folders. Adoption uses the same canonical classifier before the initial transaction. Existing same-ID generic-create conflict semantics remain intact; patch and adoption receipt replay consume no extra slot. Native and MCP source paths converge on the same business services; quota denials are mapped to HTTP 402 and stable MCP codes. Verified ready Jazz entitlement supplies the toolbar and gesture guard; stale, unverified, local or OSS state is count-only. No schema migration or permission edits.

Disposable real Jazz tests verify all boundaries, separate legacy count, viewer denial, nested counts, same-type updates, conversion denial, deletion freeing a slot, exact patch/adoption replay, one successful last-slot allocation and absent loser after restart. Focused frontend tests cover account and plan changes and preserve existing behavior. No fresh external OAuth/MCP quota journey or browser/build acceptance; live Stripe test-mode acceptance still requires authorized configuration.

## #134 - shared-file cross-process drain

[Issue](https://github.com/drunkod/dim0/issues/134); [prior deletion baseline](https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md); [admission scope](134-admission-scope.md).

Reuses the existing SQLite fence and atomic reservation checks; no duplicate fence protocol. A live SSE stream owns a durable read lease while the existing opt-in drain flag is enabled; local closure and 250 ms cross-process fence polling stop the affected stream. Lease release occurs only after stream closure. A dead worker or unacknowledged closure can leave an outstanding lease and safely block cleanup. The title operation binds an immutable receipt identity and checks the exact durable Jazz receipt, account, subject, worker, fingerprint and version before settling an original lease; no receipt or mismatch cannot settle. No automatic replay. Worker termination proof is required.

The two-process fixture uses independent processes on the same isolated local authentication SQLite database and disposable Jazz store. Account A's held real title write is fenced from process A; B denies new admissions and closes A's SSE while independent account B continues its stream and title/note writes. After a simulated lost acknowledgement and observed exit/restart, exact receipt settles once, replay reports already settled, two missing/mismatched leases remain, cleanup blocked. Fixture uses real Better Auth sessions via fixture setup, not a fresh passkey ceremony. This is not a distributed separate-host/database solution or complete account deletion; other uncertain operations, dead stream leases, generic auth/SDK/billing ingress and production deletion remain outside the qualified scope. Production deletion remains disabled.

## #129 - provider acceptance

[Issue](https://github.com/drunkod/dim0/issues/129); [provider readiness](129-provider-readiness.md). Newsletter pipeline endpoint/token and model provider environment names were absent in the inspected process environment. No live newsletter or Mapify generation, no browser-key inspection, no claim of provider completion.

## Qualification

- Final server focused regression: 50/50, including quota races, document quotas, adoption, applet source and format, account deletion recovery, ingress/patch/title, streams, grant write drain, private authorization and graceful stop. Server typecheck passed. Server lint: zero errors, ten warnings.
- Focused frontend: 36/36 in five files; lint passed. Full frontend typecheck remains exit 2 with diagnostics outside all Wave 71 changed paths; do not claim clean full typecheck.
- Existing Wave 70 combined integration 298/298 is historical evidence, not a fresh Wave 71 full-suite run. Full hosted validation and fresh browser acceptance remain required before release.
- [Delivery review](delivery.md) and [expected reconciliation trees](delivery-trees.json) preserve the verified head relationships, the newer Python adapter blob and the three-fixture correction without changing any branch refs remotely. #216 -> #217 -> #218 publication awaits separate explicit approval. All 23 open issues remain open; this is a bounded local increment.
