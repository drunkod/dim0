# Shared analyzer admission and report access (#269)

**Status: restricted fixture and proposal, not a production grant.** This does not
change [#268](https://github.com/drunkod/dim0/issues/268), the ordinary personal
Code Interpreter, OAuth scopes, or any public endpoint. The existing
[private Mac fixture](portable-mac-fixture-runbook.md) remains off by default.
Only the restricted candidate uses the extra dispatch check. Do not enable a
real provider on the strength of these tests.

## Three different decisions

| Principal on the configured private board | Confirm and launch a fixed job | Publish its result | Read metadata / download originals |
| --- | --- | --- | --- |
| Current Owner | Yes | Yes, for own admitted job | Yes / yes |
| Current Editor | Yes | Yes, for own admitted job | Yes / yes |
| Current Viewer | No | No | Yes / yes |
| Legacy admin or agent without an explicit mapping | No | No | No / no |
| Unauthenticated, outside board, revoked, wrong tenant | No | No | No / no |

This is the behavior to evaluate, **not an approved production policy**.
The server publishes on the initiating account's behalf. There is no client
publish API, no permission to submit arbitrary code or paths and no generic
board-write grant. An Editor demoted to Viewer loses launch and publish rights
but retains access to already shared reports. A removed member loses all three.
The original #268 demo intentionally allows invited Viewers to run its two
fixed commands; that exception does not transfer to production.

## Actual boundary

A scoped CodeGraph trace plus source inspection at
`23b60cdd8be0747d3b0b68767a919babfad08041` found these server paths in
[apps/server/src](../../integrations/patchboard/apps/server/src/):

1. `private-board-routes.ts` resolves the session to a Jazz account.
   `portableMacRoute` selects the opt-in private fixture; ordinary assistant
   code requests have a different handler. A supplied account ID is a
   consistency check, not an identity source.
2. `portableMacRequest` validates the configured board, origin, fixed input and
   one-use consent. It checks completed receipts before starting. On the base
   commit an Editor removed during the asynchronous staging probe received a
   **403 after one dispatch**. A denial status alone did not prove zero cost.
   In the restricted candidate the handler now verifies current write eligibility
   again after that probe, then checks cancellation and expiry synchronously
   with dispatch. This is not a distributed lock across workers.
3. `createPrototypeAnalyzerStore.publish` separately checks current access
   inside the Jazz transaction. It commits the run, three validated reports and
   their chunks together. Revocation first means no publication. Commit first
   means retained artifacts, but the removed member cannot retrieve them.
   A failed acknowledgement is not proof of success.
4. `getRun`, `read`, `download` and `readReportChunk` check membership and the
   board/run/artifact binding. HTTP serves immutable attachment bytes, not active
   HTML. `registerPrivateAnalyzerRead` separately checks the board-scoped OAuth
   grant before and after each read. It registers no launch or publish tool.

## Production gates still open

- **Authority and audience.** Approve the table or require Owner-only launch
  when a shared budget pays for jobs. Decide whether legacy admin maps to Editor
  and whether original reports are board-wide or require a narrower dataset
  grant. Until then do not expand either launch or read access. Require trusted
  tenant/store, session, board, dataset and version binding at admission, commit
  and read. No user-supplied tenant selection or permanent report URLs.
- **Cost.** Choose who pays (initiator or board owner), the time window,
  concurrent jobs and maximum units per board and payer. Reserve the bounded
  cost together with a durable request record before dispatch. Refuse when
  entitlement is unknown or exhausted. Settle measured use once, release only
  verified unspent reservations and reconcile unknown execution before release.
  The fixture's process-local busy flag and runner limits are **not** quotas.
- **Retries and revocation.** Key Jazz admission by trusted tenant, board,
  actor and request ID; fingerprint exact fixed mode, analyzer revision, dataset
  ID, version and manifest. Changed inputs conflict. An acknowledged retry
  returns the same run after fresh authorization, never a second Sheet write.
  A pending/uncertain run must not redispatch automatically, including after
  restart. Persist its reservation and reconcile by execution ID. The fixture
  spends one consent token and persists completed receipts, not an in-flight
  ledger. Add multi-worker admission/revocation ordering and a cross-tenant
  isolation test before rollout. Do not expose a general MCP write grant.

## Reproduce the synthetic checks

From `integrations/patchboard/apps/server` with workspace dependencies:

```sh
node --import tsx --test --test-concurrency=1 \
  test/portable-restricted-route.test.mjs test/portable-dispatch-window.test.mjs \
  test/portable-analyzer-results.test.mjs test/portable-canonical-rollback.test.mjs \
  test/assistant-code-route.test.mjs test/assistant-code-service.test.mjs
```

The route test uses real request handlers and disposable Jazz SQLite stores. It
models the Darwin selector in its isolated test process, stubs the fixed runner,
uses synthetic reports, and invokes registered MCP read handlers with a synthetic
grant. It checks actual dispatch counts and persisted inventory, not just status
codes. This is not macOS Python, live OAuth, a production tenant or browser proof.
Keep [#269](https://github.com/drunkod/dim0/issues/269) open.
