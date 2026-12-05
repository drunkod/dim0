# Wave 77 contract: durable managed-run accounting (isolated qualification)

Baseline 5e7ddc37b15fb5157ae3b7e2479417298f409f57. [#118](https://github.com/drunkod/dim0/issues/118) requires restored original managed/BYOK model functionality and account/entitlement parity without sharing provider keys. [#134](https://github.com/drunkod/dim0/issues/134) requires deliberate account lifecycle and preservation of other users' data. Wave 76 contract and acceptance are the precedent; its 319/319 integration belongs to 3db9c9aa, not the new candidate. CodeGraph query meter_run_managed in the older indexed worktree located ai_llm and ai_llm_stream; current active files inspected directly.

## Identity and transport

The original [meter_run_managed](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162), current backend/topix/api/router/ai.py _meter_run and backend/test/unit/api/router/test_ai_meter_run.py define a logical run billed once per accepted run ID for 3600 seconds. Missing ID charges each call. Managed calls never bypass quota via X-Provider-Key. The run ID is accounting correlation only, not auth, entitlement, proof of dispatch completion, provider idempotency, or permission to resume uncertain external execution.

Wave77 X-Run-Id is opaque lowercase canonical UUIDv4 (8-4-4-4-12, version 4, RFC variant). It is generated once by createJazzManagedClient, inside the closure, not derived from account/thread IDs or provider keys. Board submit (jazz-board-assistant.tsx), global submit (jazz-global-chat-screen.tsx), selection actions and transforms, and newsletter Mapify each resolve a fresh client for a new logical action. Same client model/tool turns and a deliberately controlled same-client retry use the same ID; new user submissions and newly resolved clients use new IDs. Account and existing origin guards stay in place. No automatic provider retry, no new retry UI, no ID persistence across reload, no sharing of ID with search/code/parse yet. Stable run recovery across restart of the browser and across independent service clients must be explicitly designed and approved. The server restart tests prove durable accounting for a supplied originating ID, not recovery of a browser's ID after reload.

Server validates exact verified subject/account, path/method, origin and the unbound-port branch before reading X-Run-Id. Unbound completion remains 503 with unread prompt even if run header invalid. When an injected port exists, missing header passes undefined and malformed nonempty/empty header returns 400 INVALID_RUN_ID before reading prompt; valid header is the fourth argument to completeAuthorizedTurn. Existing catalog prefilter stays in place. No key, plan or verified account identity is supplied by the run header. Discovery never sends it. BYOK transport unchanged.

## Disposable store and interface

All ledger implementation files are under integrations/patchboard/apps/server/test/helpers. Accept a DatabaseSync opened by an isolated test, never a production auth, billing or Jazz business database. Use WAL, busy timeout 10000ms and separate prepared statements. No new Jazz schema, permissions, dependencies or production data store. Three tables: wave77_usage_counter(scope,window,bucket,count); wave77_accepted_run(scope,run_id,accepted_at_ms,expires_at_ms); wave77_accepted_units(scope,count). Scope is JSON.stringify([verified subjectId,canonical accountId]); independent account with identical UUID does not share state. Counts include earlier/refused-window attempts; cumulative accepted units count all admissions, including missing IDs and an expired run accepted again. Accepted run row is current admission epoch, not an execution receipt. Snapshot after quiescence. Expired records and historical buckets retained for disposable evidence; no retention/compaction or production ledger cleanup policy claimed.

createFixtureUsageStore(db) owns prepared operations, not connection lifetime. createDurableManagedMeter(store,entitlement,clock) is synchronous: validate UUID if present, BEGIN IMMEDIATE, resolve synthetic entitlement and clock under shared writer lock; unknown pair -> 403 no writes. Derive rules and expiry. Existing unexpired accepted record -> 200 charged:false with no increment and no expiry renewal. Otherwise increment minute, day, month in that order; if a rule count exceeds limit, stop, COMMIT prior and refused increments, no accepted row, return 429(window). All passed -> write accepted epoch when ID exists, increment cumulative accepted units, COMMIT 200 charged:true. Roll back only unexpected DB/clock/policy failure. No await or provider work inside transaction. This closes the legacy transient dedup-before-quota race for the fixture; it is not a production port or migration.

| Case | Counter increments | Accepted unit and record |
|---|---|---|
| New permitted run | all capped windows +1 | +1 unit, new/renewed epoch |
| Same admitted ID before exact expiry | none | no change |
| No ID | all capped windows +1 | +1 unit, no run record |
| Minute refusal | minute +1 only | none |
| Daily refusal | minute and day +1 | none |
| Monthly refusal | minute, day, month +1 | none |
| Retried refused ID | enforce again; same sequential semantics | none unless actually accepted |
| Unexpected storage error | rollback transaction | none |
| Accepted then provider acknowledgement lost | already committed counters unchanged | retain unit, retain uncertain native work lease |

Legacy source backend/topix/api/utils/rate_limit/{policy,service,entitlements}.py and backend/topix/store/redis/store.py confirms sequential checked increments; Free 10/50/750, Basic 20/150/3000, Plus 40/1000/no month, OSS 60/no day/no month. UTC minute YYYY-MM-DDTHH:mm, day YYYY-MM-DD, month YYYY-MM. Monthly valid current cycle keyed by explicit [start,end] ms; at end, caller must supply next valid cycle. Reject a stale/malformed synthetic cycle instead of guessing its successor. This deliberate fixture boundary differs from the original stale cycle behavior and must be reviewed with live canonical entitlement integration. Expiry is exactly admission +3600000ms, no renewal on replay. The clock comes from test fixture only.

## Injected transport and acceptance

createFixtureMeteredPort uses Wave76 synthetic policy and durable meter, no network/credential lookup. Catalog reflects configured allowed models, not balance. Abort before charge means no unit, after accepted charge no refund. Charge before model resolution once port is called; actual Wave75 HTTP prefilter still precedes the port (legacy dependency preceded model resolution, so production status/order mapping not qualified). 429 before dispatch; successful admitted turn calls controlled provider; same-run accounting does not deduplicate provider calls. No live binding, no automatic retry.

Use Wave76 exact known-unbound rejection proof unchanged. A lost provider acknowledgement after committed metering must retain both admitted accounting and exact uncertain lease across a separately opened process. A later unbound rejection, even same UUID, settles only its own new lease and does not change usage. No general 503/429 settlement or trusted stream termination claim.

Two separate Node child processes open one disposable DB, wait at ready barrier, both invoke the real route with the injected metered port. Same account/ID -> both HTTP 200, one unit, two controlled provider calls; restarted worker -> same one unit, one additional provider call; identical ID other account -> independent unit. Last Free minute allowance: seed nine admitted requests, then two different IDs concurrently, statuses 200/429, one callback, persisted accepted=10, minute=11/day=10/month=10, winner record only; refused retry in new process -> 429 minute=12, winner replay -> 200 no additional unit. Report execution and accounting separately. These are local synchronous SQLite tests, not distributed deployment proof.

## Qualification and delivery

One required integration run at final source, focused tests, server and frontend TypeScript, targeted lint, installed Helium denial fixture with actual new distinct board/global headers. No Mapify or nested-revision rerun. Record exact SHA/tree, worker hashes, actual results and failures. Production provider remains unbound; production account deletion stays disabled. No real entitlement/customer/billing data, grants, production configuration or permission changes. Production binding requires separate approval of canonical entitlement and usage authority/lifecycle, durable run recovery and cross-service identity, anti-abuse run-ID admission, provider outcomes/reconciliation, live model tests, streaming/vision, and trusted termination. A fixture ledger cannot replace Jazz as canonical business data.

No push, merge or issue closure. See release-comparison.md.
