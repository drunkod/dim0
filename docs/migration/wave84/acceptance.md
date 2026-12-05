# Wave 84 acceptance

Baseline: 2087d458ff00547d5b1f9f43941525e8b97fc844. Final source before docs: cfdd2e1bcadd1f8b3d51f3ac8bf7c961118de1fd / 6997e71c7d7cfe3fd25b28d742c3c689dbe18686.
Focused revision: cfdd2e1bcadd1f8b3d51f3ac8bf7c961118de1fd / 6997e71c7d7cfe3fd25b28d742c3c689dbe18686. Required suite revision: cfdd2e1bcadd1f8b3d51f3ac8bf7c961118de1fd / 6997e71c7d7cfe3fd25b28d742c3c689dbe18686. First browser revision: cfdd2e1bcadd1f8b3d51f3ac8bf7c961118de1fd / 6997e71c7d7cfe3fd25b28d742c3c689dbe18686.
Later browser-only corrections, if any, do not change runtime or required suite bytes. See qualification-summary.json for exact outcomes and evidence.

## Implementation and tests

- #112 shared validator fixed-parent multi-folder body edits, immutable root folders, original ID and version checks, 500 total rows and 2 MiB. Legacy single-folder and two-folder parent-only command retained. Initial direct reproduction one folder accepted, two refused. Focused real Jazz tests two populated folders and empty sibling: child versions [2,1,1,2], folders [1,1,1], original IDs/parents, exact receipt after reopening. Stale child in second folder rejected all writes and no receipt; bounds exact. Durable IDB capture edits across two folders frozen and recovered.
- #113 existing atomic title/body patch API, one immutable subject-bound exclusive journal entry, exact both-field receipt validation and stored request equality, old rows compatible, no split request or additional writer. New explicit editor and detached recovery display both values. Live canvas keeps both canonical fields while pair unresolved, single body-only overlay unchanged. Focused tests cover malformed pair, both-field ACK, cold IDB reopen, lost response, conflict, viewer downgrade, wrong identity and compatibility.
- One new Russian UI action label; every pre-existing dictionary key unchanged, known unrelated observation-selector failure not modified.
- Focused frontend 193 passed, one pre-existing skip; server-focused 14 passed; frontend/server TypeScript and targeted lint green.
- Required integration: 348 passed of 348, exit 0, complete green=True (schema/server/MCP [2, 340, 6]). No required tests removed.
- Initial combined execution: schema 2/2; server 338/340 (client B admission lease null at existing grant-drain-worker test line 331 and parent failure); MCP not reached. Cross-process fixture took 84.2 seconds with admissions minted together and 60-second unchanged expiry. Consistent with expiry under concurrent browser load; exact cause not instrumented. Reran unchanged suite after Helium closed, no grant, permission, timeout or test assertion changes.
- Browser journey results: {"multi-folder adoption": true, "offline title and body": true, "Wave83 four-child compatibility": true, "Wave83 title-only compatibility": true}. Browser and retry details in evidence; use same-owner disposable fixture only, no independent OAuth or separate member claim.

## Executor and scope

10 verified packets (10 original and 0 corrective); 18 verified output instances, 18 distinct final paths. All bytes match latest manifests. The integrator did all tests. Specs and issue references in contract.md and handoffs/. Browser scratch /tmp/sashai-wave84.TyMWJD.

23 open issues. Hosted drafts #216 76/76 CLEAN; #217 71/71 CLEAN; #218 70/71 UNSTABLE. No push, merge, issue close, changes to security/permissions, new grants, real billing or customer/deletion activity. #112/#113 are narrow acceptance slices; broader independent MCP and member/role browser acceptance remains unqualified. Native desktop, independent OAuth, provider and observation-selector blockers separate.
