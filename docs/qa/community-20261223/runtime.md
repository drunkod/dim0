# DIM0 community integration runtime handoff

The integration candidate is separate from main. On Mac the prepared source tree uses pinned dependencies already installed in a source-compatible donor; no SDK or dependency download is required. Do not mount Personal Page authority merely by setting a feature flag.

## Reuse a matching dependency donor

In a disposable Git checkout of the exact candidate (never a live product checkout), choose a donor with identical Patchboard workspace package manifests and lockfile. The rebind helper verifies the manifest/lock bytes, refuses existing destination dependency trees, links external package real paths and binds the @patchboard/jazz-schema and account-domain workspace packages to **candidate** source. This avoids silently evaluating donor-generated schema.

```sh
export DONOR=/absolute/source-compatible-donor/integrations/patchboard
python3 scripts/rebind-patchboard-deps.py "$DONOR" "$PWD/integrations/patchboard"
```

A WebUI dependency donor must likewise match its package manifest and lock. Link its existing node_modules only in a fresh disposable checkout. Pinned runner observed Jazz 2.0.0-beta.5, Better Auth 1.7.1, MCP SDK 1.29.0, TSX 4.23.15, server TypeScript 7.0.2, Node 26.14.0, Playwright and Chromium 153. No credentials or real accounts are needed.

## Scoped tests from the candidate

```sh
(cd webui && NODE_OPTIONS="--localstorage-file=/tmp/dim0-isolated-vitest-storage" \
 ./node_modules/.bin/vitest run src/features/board/community-page src/features/board/view-data \
 src/features/board/jazz/jazz-invite-landing-page.test.tsx --maxWorkers=2 --no-cache)
(cd webui && ./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --incremental false)
dir="$PWD/webui/src/features/board/community-page"
PRIVATE_PAGE_SOURCE="$dir/jazz-personal-page-source.ts" \
 PRIVATE_PAGE_READ_SOURCE="$dir/jazz-personal-page-read-source.ts" \
 PAGE_BOUND_MAPPER="$dir/jazz-personal-page-bound-snapshot.ts" \
 node --test webui/test/personal-page-client/*.test.mjs
(cd integrations/patchboard/apps/server && node --import tsx --test --test-concurrency=1 \
 test/community-schedule-supplement.test.mjs test/account-native-patch-recovery.test.mjs \
 test/community-schedule-supplement-route.test.mjs && ./node_modules/.bin/tsc --noEmit)
```

Synthetic passkey browser proof on an installed Chromium headless binary, using dev Vite to avoid a heavy build:

```sh
export DIM0_QA_CHROMIUM=/absolute/path/to/installed/chromium
DIM0_QA_DEV=1 DIM0_QA_PROJECT="$PWD" DIM0_QA_BACKEND="$PWD" node webui/e2e/community-preview-rank-mac.mjs
DIM0_QA_DEV=1 DIM0_QA_PROJECT="$PWD" DIM0_QA_BACKEND="$PWD" node webui/e2e/community-schedule-supplement-mac.mjs
DIM0_QA_DEV=1 DIM0_QA_PROJECT="$PWD" DIM0_QA_BACKEND="$PWD" node webui/e2e/community-invitation-ux-mac.mjs
```

Each allocates new loopback ports and fixture roots, uses synthetic Better Auth/WebAuthn accounts and blocks external origins; no production browser or stores. The schedule supplement harness enables only the test-specific shared writer and frontend slot. Its normal production flags remain off.

## Verified evidence

- `c1c6d0a380d196c0c04f2d27222ef6b1e1b9f442`: real Chromium/Jazz Board configuration, concurrent preview/create (one Applet), rank live update/stale draft, RU switch, 0 JS errors (49.57s; summary recorded).
- `408ece0ce0a7276181466d189e0720471b75abee`: 122/122 frontend tests; strict frontend/server TypeScript; 3/3 real pinned-Jazz tests including 22 authenticated route rejections with no write and two replays. Real browser shared supplement: explicit Save, same Page/Applet entity, original meeting/time/markdown, legacy client update retains slot, Viewer 403, explicit clear, no reload (31.60s).
- `1f097cecf0755de6d89c2cef8a3e5bcec241d4a7`: client port integrated without resurrecting authoring controls or old localStorage. 142/142 Vitest, 30/30 client standalone Node, both TypeScript checks 0. Real EN/RU invite acceptance on current candidate (58.77s): Russian consent button fixed by existing localize prop, Viewer join once and zero writes, Board/Page switch, exact record version; signed-out English and ordinary invites also preserved. Optional shared field browser rerun on exact same client-integrated SHA: exit 0 in 31.99s, no shared regression while the personal provider is unmounted.

## Remaining gate (not a product rollout)

The real native private Page entry is still disabled and no verified browser host is mounted. The client adapter accepts an externally verified scope and never finds credentials itself. Native QA red gates remain in separate test branches until the native owner resolves exact CAS lease drainage and final read delivery after revocation. Current browser evidence proves only shared fields and invitation/rank behavior; client isolation tests use injected source. An end-to-end personal Page requires the same exact combined SHA, authenticated same-origin binding, canonical Page/lifetime/membership epoch and real Read/Write/Disconnect/Watch semantics. Keep flag off until those proofs pass.

Expanded rank/browser gate: test files from c2ddfab1980356bf95914842503f33901064bf67 exercised exact source 1f097cecf0755de6d89c2cef8a3e5bcec241d4a7 (60.18s, exit 0). Three actual synthetic accounts and four contexts, global owner Page and Viewer Board authoring denied, sparse ranks 2/4, one Applet, Viewer A revoke/rejoin leaves B/Applet unchanged, no JS errors. The test-only source is preserved in its independent branch; native red gate is not merged. Actual native personal preferences were not mounted.

## Visibility and shared permission follow-up

Visibility fix 805e4c415a13efee6dd3616d2b15324d7620e1dd (from Peter 3bc32d4): exact Mac **150/150 Vitest, 29 files** incl 8/8 visibility-gated observer tests; 30/30 standalone client Node, WebUI strict TypeScript exit 0. Hidden Page cancels observer/poll, visible reacquisition uses fresh local bind with same verified revision/version floor; terminal authority still requires a genuine new revision. Actual host remains unmounted.

Test-only shared-role matrix 3527765dcb2fb8999ee281c47effb550391a48ca (from 6c7ea910): real pinned Jazz fixture `test/community-schedule-supplement.test.mjs` exit0. Viewer legacy read includes outside-frame note, outsider denied, Viewer ordinary update/patch denied, non-owner editor can write shared supplement, downgrade rejects old receipt while read remains, ordinary edit preserves typed slot. This does not certify private preference membership/consent.

## Native checkpoint merged OFF, 2026-12-23

Exact native dd252cafeaf0a49d253aa907785c8dfd488082b9 merged as e8b387eca932503f8356499aca83a1b5c0f9acc7 (parents ef909f8 and dd252, no conflicts, no product mount). Preview stale-view guard ef909f8 independently rerun 25/25, strict WebUI tsc 0. Native prior red-gate independent QA 40/40; exact merged full fixture script 103/103 using pre-existing Nix Node24.21 (Node26 removed transform-types option; no source workaround needed). Mac pinned Jazz/Better Auth server runtime 11 passed, 1 opt-in test skipped by default, backend strict tsc 0; opt-in NODE_ENV=test DIM0_TEST_PAGE_COOKIE_LOOPBACK=1 subsequently passed 1/1 over direct actual HTTP, not product browser or proxy. Schema source-gate + runtime 6/6; three historical canvas migrations and membership migration green. New real preimage migration test commit 6bbc2adf2e7d5359f694565cc4143577ecb6f372: c436b9696000 to cbd6196f1795 old Page settings/receipts/lifetimes/board/member persisted, no inferred attempts, explicit witness survives restart (1/1).

Open red gates, kept separate: cookie expected-account mismatch/missing header in test/community-browser-expected-account-20261223 (9cb82f20; real pinned Jazz/BAuth repro), and witness recovery classifier extra claim coordinates in test/private-page-witness-claim-identity-20261223 (cb5a3fad; synthetic exact proof). Native owner is fixing both; current merged source explicitly unmounted. Still no product scope discovery/consent/tool registration. Do not mount user-facing or claim end-to-end private view.

### 14f439f: expected-account Read, exact witness recovery, dormant test host

- Exact candidate `14f439f941132c443fc27f4869cd10ce8fe8bbdc` fast-forwards the previous `c66ec47` through native `2bb08e08901e518ae3141187fcb4c799cccb32e0`, and selectively carries client commits `39f0365`, `3d81ffd`, `14f439f`. The existing visibility implementation is byte-identical to the alternate client branch and was not reapplied.
- Pinned native Mac cookie Read and actual test loopback: 7/7 pass (cookie B + expected A and missing expected account both empty no-store 404; matching cookies return their own rules; no provision). Independent exact native witness and reconciliation QA 26/26, including the original four mismatched authority claim gates and the correct eligible claim. No claim is made about a mounted product endpoint.
- Combined exact fixtures: 105/105; client Node 45/45; targeted WebUI Vitest 151/151 (29 files); strict server and WebUI TypeScript both exit 0. No dependency installs. All candidate changes are isolated.
- New native MCP Save pilot remains separate test-only loopback with an exact detached GNU/vendor launch contract. Its full vendor-dependent run was not independently repeated on the Mac; the product OAuth discovery, consent, MCP registration, and verified first-party Page host remain unmounted. The client test seam is default-off and accepts only a supplied verified context; it now sends the captured UUID in `X-Expected-Account-Id`. It does not derive actual authority or create the required verified context. Do not equate these fixtures with native end-to-end voice acceptance.

### 5702673: first-party binding adapter prepared; dormant shared views still green

- Selective client bootstrap `5ba21bc` carries exact `4d4300` additive adapter; its upstream rebase tree duplicated our prior code and was not merged. It correlates live first-party identity with a separately issued binding and opaque activation generation, but neither owner port nor the actual verified bootstrap endpoint is mounted. Standalone exact tests 6/6; combined client tests 51/51; strict WebUI TypeScript 0.
- `3e92c31` feature-off actual Chromium on Mac: 4 checks, 0 JS errors; two real synthetic passkey accounts, ordinary JSX and Board/Files/List unchanged, no Page markup, zero legacy/new private Page HTTP requests after an idle polling interval. The first 3-account run reached all four browser contexts, then cold concurrent Vite navigation exceeded the original 11s navigation limit; raw sanitized failure summary preserved, no feature assertions weakened.
- Exact `5702673f0a21d99357c80386abbedac4ebf087d3` retry: 10 checks, 0 errors, 116s. Navigation-only limit 45s; original assertions unchanged. Three real accounts/four contexts, same shared Applet and sparse rank, stale draft conflict, Viewer A revoke/rejoin leaves B/Applet unchanged, RU keyboard; zero private Page HTTP requests across Board, Page and Applet including an idle polling interval. No actual personal source mount.
- Independent real ordinary OAuth/MCP baseline on exact `c66ec47` preserved in `legacy-mcp-baseline-c66ec47.json`: discovery `board:read`, `board:write`, `offline_access`; Viewer read-only sees 12 tools; Viewer read/write and Editor read/write see identical 34 tools. Viewer write denied without mutation, Editor write +1 revision and Viewer reads same record; no Page tools. Fixture `webui/e2e/community-legacy-mcp-baseline-mac.mjs` supports comparison after true Page test mount; this is pre-mount evidence only.
