# Wave 70 - local implementation and qualification

Pinned baseline: `c8223e22c01c294532201427d327a9b3e0e37089`. The correction and feature branches are independent. Delivery scope is local implementation, isolated fixtures, and read-only review; no remote GitHub mutations, live provider calls, real account deletion, real billing data access, or permission-setting changes.

## Delivery correction (#218)

[Failed hosted job](https://github.com/drunkod/dim0/actions/runs/47371210334/job/145174274800): catalog, record and saved-view migrations expect the complete board object but omit the new `documentQuotaVersion: 1`. The [migration default](https://github.com/drunkod/dim0/blob/c8223e22/integrations/patchboard/packages/jazz-schema/migrations/20261204T155403-wave69-checkout-document-quota-472f18ac7b89-86481dd14762.ts#L9) is authoritative. Add only this field to each expected object; preserve deep equality and other assertions. Local correction `fix/wave70-migration-expectations` at `b591069652bea300be3241ed78fadba0a2c1c583`: 3/3 tests passed. See [delivery](delivery.md) for the read-only verified queue and approval-dependent reconciliation sequence.

## #130 - document entitlement

The document badge uses the existing verified Jazz billing scope and shared `jazzDocumentLimit`, activated for individual board routes. It shows count only while loading, unverified, local or OSS; no legacy-plan fallback on synced Jazz boards. Other toolbar behavior remains unchanged. Free boundary 3/4, paid Basic 10/11, Plus 25/26, OSS unlimited, replacement and exact replay are verified in disposable Jazz fixtures. A distinct owner and editor racing for the final Free slot commit exactly one document; the loser has no document or receipt, and restart preserves the count, winner replay and denial. Original policy and authorization checks are unchanged. [Stripe readiness](130-stripe-readiness.md) records absent test configuration; no real provider journey.

## #134 - bounded account drain

Existing opt-in native work leases now cover application-owned authenticated GET/account resolution, OAuth consent page and approval, and canvas SSE opening. New admission is refused after the durable fence; already admitted work may settle; ambiguous responses retain durable leases. SSE registration is bound to the verified subject and SQL store; after the exact fence commits, close the subject's streams. A real two-stream A and one-stream B loopback fixture proves both A streams close before heartbeat, reconnect is denied, and B receives an independent update.

For authenticated native canvas patch POST, bind the original lease before dispatch to server-derived immutable operation IDs, version and fingerprint. The server-only recovery helper checks exact fence/subject/account mapping, explicitly verified terminated worker instance, no active local work, matching authoritative Jazz receipt and event, then deletes only the exact SQL lease. No note content is written to the correlation ledger. A real subprocess exit and reopen prove one exact lease settled; two absent/mismatched receipts keep cleanup blocked. An authenticated route test forces lost acknowledgment after real commit; exact retry returns the prior receipt without a second event or clearing the old unknown lease. Existing permission, origin, receipt and event validation are retained. The extra executor's three files add stronger actual route and two-stream tests and complete same-subject closure attempts.

This is not global production deletion qualification: tracking remains default-off, production deletion unmounted, generic Better Auth/Jazz enrollment/provider ingress and signed billing webhook coordination are outside this increment. Proactive SSE closure is single-process. Non-patch uncertain operations remain unresolved; explicit worker termination proof is required for recovery. Conservative tracked GET failures can still leave unresolved leases. Stripe retirement/history and ownership disposition still need approved treatment; no real account or billing records were accessed or deleted. See [ingress review](134-ingress-review.md).

## #129 - configured providers

See [provider readiness](129-provider-readiness.md). No authorized newsletter/Mapify test provider supplied, and inspected environment lacked configured variables. Existing controlled evidence is not live inference; no actual article/map result claimed.

## Verification

Ten initial Luna-low exact-copy executors and one additional proof executor, all exit 0. SHA-256 verified 29 outputs across 26 distinct paths: 23 feature paths and 3 correction paths. Files in handoffs contain exact specifications, issue/documentation links and immutable outputs by manifest. The integrator alone reviewed and tested. [Worker manifests](evidence/verified-workers.json), [final feature manifest](evidence/final-source-manifest.json), [qualification summary](evidence/qualification-summary.json).

- Separate correction migrations: 3/3.
- Focused server: 9/9; existing regression: 58/58; strengthened ingress: 3/3.
- Focused frontend: 57/57. Targeted ESLint and final server TypeScript: pass.
- Complete package integration validation: Jazz runtime 2/2, server 290/290, MCP 6/6. Combined local qualification used a temporary exact overlay of the correction, isolated process environment, and restored the original three feature-branch files afterward. The 298 tests include earlier focused cases; do not sum overlapping suites.
- Full frontend TypeScript remains non-green (existing dependency/type diagnostics, none in changed paths). No fresh production build, Helium journey, external test-mode billing or live provider inference. No new hosted checks.

All pre-existing hosted checks remain mandatory before approved delivery. No issue is closed by this local work. No push, merge, PR change, or remote issue comment performed.
