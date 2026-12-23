# DIM0 personal Page: isolated native MCP Save

**Application:** `dd252cafeaf0a49d253aa907785c8dfd488082b9`, tree
`9dd0ad93dbd2ffa863109cfbe02414e167d3ee1a`. Run only in a clean detached
cloud copy of that revision, with the add-only pilot patch applied without
staging or committing. Do not mount the pilot on product startup.

**Tool:** `save_personal_page` via stock MCP HTTP at
`POST http://127.0.0.1:<ephemeral port>/patchboard-private/api/personal-page/mcp/v1`.
It's a stateless per-request server and lists exactly this tool. It starts only
when `NODE_ENV=test`, `DIM0_NATIVE_PAGE_MCP_SAVE_PILOT=1`, explicit application
opt-in, and a trusted server-owned exact resource host factory are all supplied.
Before injection, without a bearer, with an invalid/revoked Page bearer, or for
an unmatched path it stays closed (HTTP 404). No cookies, Board fallback, GET
route, shared data update, or refresh grant.

## Strict input
All four fields are required; there are no tool argument defaults. Both objects
reject unknown keys. Example for the synthetic initial Viewer A fixture:
```json
{
  "membershipEpoch": "00000000-0000-4000-8000-000000000005",
  "expectedVersion": 4,
  "requestId": "http-save-1",
  "rules": { "hideOptionalDescription": false, "meetingPlace": "normal" }
}
```
- `membershipEpoch`: UUID-shaped hexadecimal (8-4-4-4-12); must equal the epoch
  in the original verified binding, not merely have the right format.
- `expectedVersion`: integer from 0 to 2147483647 inclusive; obtain current
  private Page version from your approved Read. A new accepted mutation advances
  it by one if the rules changed.
- `requestId`: 1–128 characters drawn from ASCII letters, digits, underscore
  and hyphen. Reuse an ID only for the exact original command.
- `rules.hideOptionalDescription`: Boolean. `rules.meetingPlace`: `normal` or
  `first`. To reset request explicit `false` and `normal`. It changes only
  that participant's presentation. It cannot alter required event data, Board,
  Applet, account, Page identity, audience, or ordering.

## MCP results
MCP text content contains one JSON object. A confirmed result is
`{ "kind": "committed", "receipt": { "membershipEpoch": "...", "requestId": "...", "version": 5, "changed": true } }`;
this is persistence evidence, not delivery acknowledgement. Error results set
`isError: true` and use:
- `{"kind":"denied","code":"PAGE_SAVE_UNAVAILABLE"}`: denied before admission.
- `{"kind":"rejected","code":"PAGE_SAVE_REJECTED"}`: known not committed, such
  as a stale version or conflicting reuse of the same request ID.
- `{"kind":"unknown","code":"PAGE_SAVE_OUTCOME_UNKNOWN"}`: no reply can be
  confirmed. This is not a rollback; an exact authorized replay may recover the
  business receipt but does not settle a different/original unresolved lease.

Malformed tool inputs are rejected by the stock MCP SDK before action. The Page
grant is a singleton `page:personalize`; no Board tools or Board scopes and no
refresh are accepted by this detached profile.

## Portable launch using the already-prepared isolated dependencies
Use Node 24.24, MCP SDK 1.29.0, Jazz and its normal GNU Node addon
`2.0.0-beta.5`, Better Auth/provider 1.7.1. The fixture verifies app SHA/tree,
schema and native addon, vendor source HEAD
`2344536054f9164ca5d1670c270d299049ee233e`, staged vendor tree
`3413c038cf8ed974dc38cc8dc7ff6d6a6226a51b`, entry and runtime chunk. Verify
the original provider dist manifest separately before executing (SHA‐256
`8ba911f3f43d84ad8d10e69720fc1e589b63c60080ef9a5636c11cb152496a16`).
Use exact pinned package links in the disposable app and schema roots. No
dependency install, UI build, CI, or actual account is needed.

```sh
# APP = absolute exact detached app checkout (pilot files present but unstaged)
# PROVIDER_DIST = absolute verified vendor packages/oauth-provider/dist
# PROVIDER_MANIFEST = absolute original PROVIDER_DIST_SHA256SUMS
(cd "$(dirname "$PROVIDER_DIST")" && sha256sum -c "$PROVIDER_MANIFEST")
RUN_TMP="$(mktemp -d)"
trap 'rmdir "$RUN_TMP" 2>/dev/null || true' EXIT
env -i PATH="$PATH" HOME="$RUN_TMP" TMPDIR="$RUN_TMP" NODE_ENV=test \
  DIM0_NATIVE_PAGE_MCP_SAVE_PILOT=1 NODE_NO_WARNINGS=1 \
  BETTER_AUTH_TELEMETRY_ENABLED=false GIT_OPTIONAL_LOCKS=0 \
  timeout 70s node --experimental-transform-types \
  "$APP/docs/review/personal-page-native-mcp-save/run-fixture.mjs" \
  "$APP" "$PROVIDER_DIST/index.mjs" \
  2184a5adc441af9ee0775b45c3b38986130d1d45a3ce6fd7dd1e035bbcb28237 \
  authorize-D1K2kRmi.mjs d88308bb1c29d65d4254a456704534c6cbeca12730224c9b18bbcfd7ccdad9ed
```

The QA launcher creates two synthetic accounts and a disposed native SQLite
issuer and Jazz store. It uses real detached Better Auth S256 code exchange,
real signed Page JWT/issuer/JWKS and existing committed Page origin/grant
checks, then actual stock MCP Client/Server HTTP and the same native Jazz
serializable attempt witness, settings and business receipt. Actual OAuth
refresh was refused; the signed token stopped admitting after real Disconnect.
Exact retry, stale/conflicting writes, persistence before reply suppression,
and B's independent uncertain original lease are exercised; credentials are
neither printed nor saved. The browser consent-selection bridge is still
fixture-owned. The pilot uses the current verified-origin reader, which rejects
Pending; continuation of a previously admitted in-flight operation through that
specific OAuth/Pending boundary and mounted real-user consent are not claimed.
No mounted application, CI, production, real credentials or protected data.
