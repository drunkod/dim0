# Private Page genuine end-to-end gate on Mac (2026-12-23)

Runner: run-fixture.mjs in this directory; syntax and actual MCP SDK imports verified. Does not edit product source or use fake provider, simulated rules, real ChatGPT tokens, injected browser bearer, or external accounts. It uses exact Git candidate + synthetic local data and all real application entrypoints.

## Observed exact dd252cafeaf0a49d253aa907785c8dfd488082b9

Isolated sparse clone at /private/tmp/dim0-page-oauth-e2e.3JcZhy/repo, 30MB source. Existing pinned deps re-bound to isolated source with rebind.py and top-level WebUI modules linked individually. Browser cache excluded from donor. Actual migration, private-demo and Vite ran; actual RFC9728, RFC8414 and MCP SDK discovery succeeded. Both metadata scope checks false; exit **2 BLOCKED**, not acceptance. Evidence:
/var/folders/_j/k4w32bnn6fb6jqmd6vykbyx40000gn/T/dim0-private-page-evidence-1X0ea2/summary.json

Provider Auth still advertises board scopes, private-demo personal entry enabled:false, Native Save composition lacks mounted caller. No consent or MCP tool names exist on this SHA. Browser GET source added at /patchboard-private/api/personal-page/browser/v1?board_id=<>&page_id=<canonical>&[layer_id], exact response {membershipEpoch,version,rules,lifetimeId}; same-origin cookie only, no bearer. No expected-account header validation in new native adapter yet; keep agreed browser header in acceptance and ask the integration owner to validate or explicitly settle the contract. Do not waive on speculation.

## Reproduce preflight only

```sh
DIM0_QA_PROJECT=/absolute/isolated/checkout DIM0_QA_SHA=<exact-commit> \
 DIM0_QA_DEV=1 DIM0_QA_PREFLIGHT=1 \
 /opt/homebrew/bin/node /absolute/qa-runner/docs/review/personal-page-e2e-mac/run-fixture.mjs
```
Checks clean tracked source, fresh secret/auth/Jazz data, loopback-only ports, RFC9728 resource challenge and authorization metadata/SDK. It stops before Chromium when page:personalize absent. Exit 2 is an explicit mount/contract blocker not a pass. Exit 1 is test failure. Do not mark preflight as full acceptance.

## Full exact merged candidate

First receive from native lead the actual Page-specific consent UI path and exact selector labels (board, canonical Page, approval button), two registered MCP tool names, stale CAS error identifier, actual snapshot/receipt JSON paths (from structuredContent or single JSON text result), and any named reviewed isolated dev enable flags. Populate contract.template.json; nulls are deliberately invalid. No fallback to legacy board consent or test-only direct token mint. If implicit Page consent presentation replaces explicit select, adapt only the verified real consent action and assert exact canonical Page displayed; do not mock issuance. Require exact approved vendor/runtime if provider patch needed.

Current cookie endpoint/read version are literal observed values; root-scope request must select exact board_id and page_id, with no layer_id. The caller must transmit same-origin Cookie and X-Expected-Account-Id, never Authorization. The harness requires independent membership epochs and same lifetimeId in real v0/v1 reads. Confirm reviewed server target and account-fence contract before running.

```sh
DIM0_QA_PROJECT=/absolute/isolated/checkout \
 DIM0_QA_SHA=<exact-merged-commit> DIM0_QA_DEV=1 \
 DIM0_QA_PAGE_CONTRACT=/absolute/reviewed-contract.json \
 DIM0_QA_CHROMIUM=/Users/test/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell \
 /opt/homebrew/bin/node /absolute/qa-runner/docs/review/personal-page-e2e-mac/run-fixture.mjs
```
One integration owner runs this once on a clean combined SHA. The fixtures use genuine WebAuthn virtual passkeys and distinct Organizer/A/B accounts, real board invitation, real shared schedule supplement API for a baseline, two separate actual Page-only OAuth grants (S256 + dynamic registration + real localhost callback; existing A/B Page tabs remain mounted). MCP SDK lists exactly two Page tools, actual Save returns confirmed receipt, same-origin authenticated browser polling returns exact A membership/version/lifetime and DOM hides only optional prose within 3s of ACK, B stays v0, preview makes zero personal GETs, shared canvas remains byte-equivalent. Then exact receipt replay, explicit stale CAS denial, reload, and reset via actual MCP Save with 3s bound. Browser contexts never receive bearer tokens; credentials are not included in evidence. It verifies no overlapping polls and no unexpected DOM reload through first Save. Only sanitized trace markers and synthetic screenshots are retained; actual service and fixture DB stop/clean in finally.

Separate sprint gates remain: real revoked membership and new epoch, Disconnect native issuer/lease and stale CAS release red, simultaneous/ambiguous writes native gate, official queue sparse-rank and EN/RU controls. Those are independent owners; do not represent this first hide/reset proof as all sprint acceptance.

## 2bb08e0 / 8dedfc4 actual update

Native 2bb08e08901e518ae3141187fcb4c799cccb32e0 detached Save pilot tool is `save_personal_page`, POST /patchboard-private/api/personal-page/mcp/v1. Explicit confirmed MCP text JSON {kind:"committed",receipt:{...}}; stale CAS is isError with PAGE_SAVE_REJECTED. The pilot has only Save (no product Read tool), fixture-owned consent bridge and no advertised Page resource from production startup. Do not select this pilot path for full app proof or claim full Page scope is mounted. Real integrated resource path is still to be supplied by native host owner. The harness accepts explicit `mcpResourcePath` under the same app origin and requires discovery, actual protected consent marker _ba_verified_consent, no preapproved code, exact original resource/scope and signed Page JWT, with distinct A/B grants; no Board scope or refresh/ID token.

Native fe2bc1f now validates exact lowercase X-Expected-Account-Id against verified live session before read and final buffered emission; client 8dedfc4 sends the same header and same-origin credentials/no-store/redirect:error on concrete Page locator. The test expects that contract. Actual product call site still absent at common 14f/45704b; test-only source is not acceptance.

New final phase tests real browser visibility: hold one actual outgoing GET using route timing only (no mock response), switch to genuine second tab and require document.visibilityState hidden, verify that in-flight request actually failed with ERR_ABORTED, no further GET while hidden across >2s, then return to visible Page and require a fresh authorized read of reset version and same canonical membership/lifetime. A browser incapable of producing hidden state is explicitly BLOCKED for this gate, not simulated. Shared Board/Applet/B remain unchanged. No provider/route fixtures are reused from the separate native witness pilot.
