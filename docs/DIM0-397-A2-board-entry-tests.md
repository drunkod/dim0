# DIM0 #397 — INSTANT A2: isolated Board entry switch tests

Base commit: `71931f240bc0b77f8f9a188d652201f72402f6fc`.

## Boundary

Only adds `integrations/patchboard/apps/server/test/community-page-board-entry-switch-parity.test.mjs` and this test description. No product modules, native auth, server/listener, shared fixtures, app composition, production flags, main, deployment, or GitHub Actions are changed.

## What the tests exercise

The test imports the existing `createBoardPageFirstCreateEntry` implementation and creates a fresh synthetic dispatcher retaining a separate ordinary Board fallback. It asserts:

1. Missing and `enabled:false` entry remain absent and do not call the birth service; three ordinary Board requests retain their original responses.
2. An explicitly enabled entry intercepts only the exact first-create path; ordinary Board paths still use the same fallback and return the same responses.
3. Cross-account, wrong Origin, Authorization header, query string, or invalidated write admission cannot invoke the birth service.
4. A scoped in-memory receipt stand-in returns 201 for first creation, 200 for exact replay, and 409 for conflicting use of a request ID, with no second synthetic insertion.
5. A simulated uncertain commit returns 503 `COMMIT_OUTCOME_UNKNOWN` and `read_before_retry:true` without a second birth call or any ordinary-note fallback.

## Limits and host dependency

This intentionally tests **composition behavior in a synthetic dispatcher**, **not** a live `privateBoardRequest` session or native account lease. The in-memory receipt stand-in is **not** a SQLite/transaction/atomicity test. Native store semantics belong to the separate first-create service tests. The stock host at this base SHA has an optional `pageFirstCreate` argument, but does not yet compose a birth service and pass that argument. A1's source integration must be independently reviewed and retested at the joint candidate SHA. The default-off behavior of a production host is not fully proven by this synthetic test alone.

Local command, from the package workspace with dependencies installed (does not start a listener):

```sh
node --import tsx --test test/community-page-board-entry-switch-parity.test.mjs
```
