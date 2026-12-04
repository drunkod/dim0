# Wave 53 — integrated global association, selection control and visibility

## Integration
- #207 merged at 52eea818 after 60/60 hosted checks.
- #208 head 4c8dd579 reconciles squash-equivalent main without changing its previously tested tree. New hosted checks required.
- #209 head f4f57558 integrates the Wave 51 and Wave 52 histories; both sign-in and workflow conflicts resolved. 52 earlier native journeys preserved, with a 53rd Wave 53 journey added here.
- This candidate is stacked on #209; no issue closure or production deployment is claimed.

## Exact implementation and verification
Ten parallel Luna-low printing-press packets plus four corrective packets all exited 0 and matched the architect's exact SHA-256 files. See handoffs/ and packet-verification.json. The integrator generated the additive Jazz schema and migration; private permissions were not changed. No worker was asked to build, test, commit or push.

#117: Store the optional attached board ID on the account-private global thread, using existing versioned receipt/journal commands for attach/remove. Attaching requires current board membership, removal remains available after revocation. An existing thread ignores stale URL hints. The current attachment is bounded read-only board context, not a restored board-writing tool suite. Browser A/B passkey reopening and detach, foreign account denial, rename/delete, and restart/server CAS tests passed. An immediate rename-to-delete stale-version race was reproduced and corrected by applying the rename receipt before clearing pending.

#81: Reuse the original selection-context control and disable selection-specific context for the next turn when off. Board inventory remains available; selected body and IDs are omitted from current request context. Historical messages and separately configured screenshots are not erased. Scripted-provider request proof passed with unchanged canvas. Source comparison to original signed-in code at 1bf00bae, not a matched original signed-in backend run.

#133: Add private-default visibility and a separate version, owner-only native PATCH with CAS, authenticated public-only canvas snapshot/context authorization. No automatic membership, OAuth/MCP grant expansion, anonymous access, offline public copy or document/asset authorization. Existing strict permissions remain unchanged. The issue's original UI had no active visibility-setting control; no new cosmetic toggle was added. Full server visibility transition/restart test passed. The browser exercised private and public role matrices, stale/non-owner rejection, unrelated MCP grant denial, unchanged membership and asset/doc denial, then reached the native canvas host but failed at the Board contents text visibility assertion. Re-privatization eviction and the last browser matrix are not verified. Do not claim #133 complete.

#109: Explicit invitation acceptance, global-thread sign-in return and ordinary board return passed in the combined browser build.

## Test results and blockers
- Server typecheck passed; initial server fixture reused a deleted row ID during cleanup. After allocating a fresh ID the 31 focused server tests passed.
- Initial native typecheck and lint passed (one existing hooks warning), 40 focused native tests passed.
- Initial combined browser run omitted virtual passkey capture flag. Second run proved association and exposed rename/delete race. Final installed Helium run proved global association/sign-in, explicit invitation/board return, selection-context: 3/4 journeys passed. Public visibility UI assertion failed, so combined exit is nonzero.
- A local pnpm invocation attempted workspace installation into the shared symlinked dependency directory; stopped that installation. Final full application typecheck reports duplicate/incompatible Tiptap and floating-ui dependency types in the reused node_modules. This result is nonzero, not waived or represented as a clean typecheck. Hosted clean-install validation is required.
- No live provider key or matched original signed-in runtime was used; model requests were scripted. Real Jazz, passkey sessions and OAuth/MCP access boundaries were exercised.
- All changes remain draft until combined public-board native UI/eviction and hosted gates qualify.

Evidence: evidence/verification-summary.json, evidence/wave53-closeout-result.json and per-journey JSON. All records concern disposable fixture accounts; no browser storage, credentials, bearer invitation URLs or full diagnostic dumps are published.

References: https://github.com/drunkod/dim0/issues/117, https://github.com/drunkod/dim0/issues/81, https://github.com/drunkod/dim0/issues/133, https://github.com/drunkod/dim0/issues/109.
