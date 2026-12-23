# C5T: C4T conditional approval contract audit

Baseline: bb2e907f3f6f4c7e710c3aa0677eaa01b116cf48.
C4T: 839f57116e488be8ba6ad339506ba6037fd9405d, whose parent is that baseline.
This is a test-only audit, not a supported provider integration or evidence of product behavior.

## Registration and skip reporting

C4T unconditionally calls registerC4TContract(undefined) at module evaluation. The standalone file registers eight tests, all marked SKIP with reason "supported harness not supplied". Node exits successfully with zero passes: this means the file loaded and registered, not that any acceptance case passed.

The exported registration function can be called by another module with a factory, but importing it also executes the unconditional registration: that caller gets eight extra skipped cases in addition to its eight registered cases. The comment suggesting import and call does not mention this duplication. Do not interpret aggregate green status or a skipped case as acceptance. A future, separately reviewed integration should make registration unambiguous and report exactly which eight cases ran; this audit adds no harness and changes no registration.

The server package at C4T has no test script. Discovery by another project-level command has not been established here; explicitly selecting this file is the only registration checked. A factory that is truthy but is not a function does not trigger the skip and fails at execution; an absent/falsy factory skips. A factory rejection occurs before the try/finally, so close is not called for a failed factory. These are contract limitations, not proof of a functioning adapter.

## Acceptance gates

Before claiming any behavioral acceptance, all of the following must be evidenced against isolated data using separately reviewed, supported real provider and first-party Jazz-backed entry points:

- Confirm a supported provider approval contract and actual first-party explicit Page selection/admission, with current authoritative Jazz binding. No fabricated credentials, sessions, issuer or substituted approval.
- Execute each of the eight named C4T scenarios without skips, failures or missing assertions; publish exact revision, command, case counts, skip reasons, and environment. The original unconditional eight skips must not be mistaken for executed cases.
- Verify denial/cancellation and absence of admission; verify exact account, client, resource, Board, Page, Page lifetime and membership epoch bindings; check current membership and fail closed when Jazz is unavailable.
- Verify withdrawal, provider revocation, membership removal, refresh, rejoin and Page recreation, including that an old admission does not revive and that new explicit approval is required.
- Compare ordinary Board baseline and candidate using real observed consent denial, scopes/tool lists, read/write, refresh and revoke; the 12/34 counts and equality alone do not prove which scopes were approved or that the individual outcomes are correct. Preserve evidence of scope and role, including expected denial for unauthorized operations.
- The positive case currently asserts successful Page read but not successful Page write; do not claim approved write acceptance from C4T alone. Similarly, Boolean mismatch and snapshot results depend on the adapter's observations; review their provenance and avoid self-fulfilling stubs.
- All acceptance requirements remain conditional until the supported integration exists and the scenarios actually run. C4T does not itself establish a provider API, an authority seam, production rollout readiness or a complete security proof.

## Observed check

On Node v24.24.0, an exact GitHub-fetched copy of the C4T file was run with `node --test c4t-original.test.mjs`: 8 tests, 0 pass, 0 fail, 8 skipped, exit 0. No adapter, product runtime or CI was run. The copy was fetched from the C4T commit; no full checkout at that SHA was available locally.
