# Wave 72 local qualification

Qualified source commit: `ad81c2f26082712e047c1aa7bfcc9e03a95c9a62`. Exact tested tree: `7f8054bd0c26119c30e57e5c17672c14082c98ad`. This evidence-only follow-up does not alter runtime code. Both original local branch heads remain intact. No merge, push, issue closure or change to production permissions or billing/customer data.

## Implementation and handoffs

Seven Codex CLI executors ran in parallel with gpt-6-luna / low as exact-copy workers. All 22 expected output files matched the architect-supplied SHA-256 manifest. The detailed implementation specifications, source references and permitted edits are in [handoffs](handoffs/); see [worker hashes](evidence/verified-workers.json) and [tested file hashes](evidence/final-source-manifest.json). The attempted grouped dispatch of workers 2-4 was blocked before reaching the device and was not retried or rerouted.

- [#130](https://github.com/drunkod/dim0/issues/130): count canonical quota nodes outside the active folder plus the live scene count. Reset derived state on scope change, preserve local-board and folder limits. Browser acceptance in installed Helium seeds nested records, performs real creation gestures, checks 9/10 to 10/10 applets and 29/30 to 30/30 sandboxes, verifies no extra create request at cap, and verifies persisted counts after reload in root and nested folders. [Browser evidence](evidence/toolbar-result.json). Independent external MCP quota denial, mixed-client final-slot contention and live account-switch acceptance remain unverified in this wave; existing MCP and account-context regressions pass.
- [#134](https://github.com/drunkod/dim0/issues/134): disposable two-process crash fixture uses shared authentication SQLite and separate isolated Jazz stores for independent accounts. Observed abrupt child exit leaves exact stream lease durable across restart; incorrect worker/operation/subject recovery attempts cannot settle it; independent stream receives its own updated record. Cleanup remains blocked. [Crash evidence](evidence/crashed-stream-result.json) and [recovery contract](134-stream-recovery-contract.md). No production stream settlement implemented: durable trusted worker-incarnation/termination attestation is missing.
- [#129](https://github.com/drunkod/dim0/issues/129): [provider readiness](129-provider-readiness.md). Newsletter pipeline endpoint/token and applicable model/search environment variables absent in inspected process environment. Mapify's account-specific configured model was not inspected. No real provider/customer access or calls.
- Local delivery: the three typed migration fixture files are byte-identical to b5910696 and the Python newsletter adapter is byte-identical to #216 at 97cc3c6b. [Delivery manifest](delivery-candidate.json). No branch merge.

## Verification

- Full registered Patchboard integration: 302/302 passed (2 schema, 294 server, 6 MCP); zero failures, cancellations or skips.
- Focused server: 4/4; focused frontend: 46/46 in 7 files. Server TypeScript and focused frontend lint passed.
- Production Vite build and Helium quota journey passed. This is not a full native build or clean hosted verification. Python adapter syntax parsed without importing or invoking providers.
- Full frontend TypeScript reports diagnostics in the same 20 unchanged baseline files as Wave 71, with no changed-file diagnostics. Full frontend typecheck is not green.
- [Machine-readable qualification](evidence/qualification-summary.json).

## Delivery boundary

Original heads b4713143 and b5910696 preserved. #216 -> #217 -> #218 remains the external delivery sequence. #218 still requires publication of the correction, and release requires separate approval. This is local evidence only; all 23 remote open issues remain open.
