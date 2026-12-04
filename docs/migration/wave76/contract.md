# Wave 76 contract: managed inference and account-work settlement

Baseline b3cc5e5f. [#118 managed model parity](https://github.com/drunkod/dim0/issues/118), [#134 account deletion](https://github.com/drunkod/dim0/issues/134). CodeGraph query meter_run_managed in the older index located both original LLM entry points; current files below were inspected directly. See local docs/migration/wave75/acceptance.md, docs/migration/wave75/transport-contract.md and the existing disposable account-native-ingress / account-cross-process tests.

## Exact native-work completion proof

Wave 75 intentionally returned 503 MANAGED_MODEL_UNAVAILABLE from the unbound production completion route before reading the prompt. The tracked native ingress had already admitted its own durable lease. The generic settlement status allowlist deliberately excludes 503. It must remain that way.

Only the unbound managed completion branch, after verified subject/account, exact route/method and same-origin validation, can mark its exact Response object with the exact admitted Request and AccountWorkLease objects in a module-private WeakMap. The production private-route caller supplies its existing lease; no wire data can supply it. The ingress consumes this marker once for the same request, response and lease and settles the existing exact id/subject row. No generic 503, configured-port error, copied response, client-supplied field/header, new lease, lost response, timeout, elapsed time or process absence is proof. No permissions, flags, database schema or production deletion/provider settings change. A crash before this verified settlement remains conservative and unresolved.

## Original model and quota evidence

- [router ai.py](https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py); current local backend/topix/api/router/ai.py: RUN_TTL_SECONDS=3600, _meter_run, meter_run_managed, _resolve_managed_model, ai_llm and ai_llm_stream. Both endpoints require an original access JWT. _meter_run charges the first managed call for (user_id, X-Run-Id), later calls in the hour deduplicate, a missing run ID meters every call, and a rejected first enforcement removes the dedup slot. A caller X-Provider-Key never bypasses managed metering. The dependency executes BEFORE resolving the model; successful metering is not refunded just because model resolution or provider completion later fails.
- Local backend/topix/api/utils/rate_limit/{policy,entitlements,service}.py and backend/topix/store/redis/store.py. Billing active: free/basic lite only; plus lite/pro. Active/trialing/past_due grant paid tier; incomplete/canceled fall to free. Billing inactive: OSS plus/all tiers, minute burst 60, no day/month cap. Free minute/day/month 10/50/750; basic 20/150/3000; plus 40/1000/unlimited monthly. UTC minute/day, monthly billing cycle when valid else UTC month. Legacy Redis increments windows in order, even a rejected check increments that window; earlier increments are not rolled back if a later window rejects. See backend/test/unit/api/router/test_ai_meter_run.py.
- Local backend/topix/config/catalog.py: is_model_allowed checks reachability AND tier. _resolve_managed_model documents 403 for denied tier and 503 for unconfigured route; in practice an unreachable explicit model can fail the first reachability check with 403. default_resolved(tier) falls back to any reachable model if the requested tier has no model. Do not reproduce an out-of-tier auto fallback; fixture clamps fallback to already allowed models. This conservative correction and precise production status/order mapping require review.
- Local integrations/patchboard/apps/server/src/jazz-billing.ts: effectiveJazzBilling is a pure canonical plan/status calculation, readBillingRow validates account identity, summary rollout is opt-in. The Jazz accountBillingStates schema exists; there is no approved managed-run entitlement/counter binding or cross-service run identity. No billing reads of real accounts, no legacy SQL/Redis adapter, no new permission or billing rollout.

## Synthetic decision table (test-only)

| Case | Advertised catalog | Admission / accounting |
|---|---|---|
| Unbound production port | empty | existing 503 before body read or meter, zero dispatch, exact known lease settles |
| Verified free/basic or paid status downgraded | configured lite only | explicit admitted lite or auto resolved among allowed models |
| Verified plus/OSS | configured lite/pro | explicit admitted model; auto simple prefers lite, complex prefers pro if allowed |
| Wrong subject/account pair | empty | reject 403 before meter or provider |
| Explicit denied tier | absent | fixture decision 403; original dependency can have already metered an accepted run |
| Allowed tier but provider unconfigured | absent | fixture decision 503; original unreachable explicit model can return 403 as noted |
| Exhausted allowance on a new run | catalog still describes permitted configured models, not a balance promise | 429, no dispatch, no accepted dedup slot; retry re-enforces |
| Accepted run, later calls / retry within 3600 s | same tier/config check per call | no second unit, even if prior provider response lost; no automatic retry |
| Accepted run then model denial or provider uncertain | same policy | admitted unit is retained; unknown provider outcome must retain its separate work lease |

Fixture policy and meter live under test/helpers, use synthetic accounts, explicit classification labels and fake clock only. The meter reproduces sequential quota window increments and same-run accepted-unit dedup; it is synchronous and in memory, NOT a durable or distributed production ledger. Discovery describes tier/configuration independently of a run's allowance. Wave75 HTTP prefilter rejects absent selections before invoking the port; the synthetic legacy ordering test is intentionally separate, and does not claim that actual HTTP route statuses/accounting have production parity. Production requires approval of canonical entitlement read, atomic shared/durable usage ledger, stable originating run identity shared across managed LLM/tools and retries, exact provider/config/classifier, response semantics, and lifecycle/termination. No binding added; no live billing or provider access.

## UI qualification

Preserve saved BYOK preferences but never fall back from an explicitly managed selection. A controlled stale-catalog denial at 403/429 should render a sanitized actionable notice and preserve the existing conversation reconciliation behavior. Test in disposable Helium on board/global, block external provider requests and assert zero fallback. Actual production unbound response remains the same. Reuse Wave75 successful board/global and Mapify evidence; do not rerun unrelated journeys.

## Delivery

No production inference or account deletion enabled, no grants, push, merge, or issue closure. Record the baseline reproduction, exact-tree integration suite, focused typechecks and Helium denial journey separately. Preserve prior source-qualified evidence and b5910696 independently publishable.
