# Wave 45: restore the native code interpreter (#120)

Issue: https://github.com/drunkod/dim0/issues/120. Parent: `ab1136b89e97207c543d88a92e896198092932f0` (PR #202). Original reference: https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/agents/assistant/code.py. Original tool and consent/response contracts are preserved; Jazz uses an authenticated same-origin service rather than the old application database endpoint.

## Implementation

- Configured Daytona ephemeral Python/JavaScript sandbox, no sandbox network, no host execution or mounts. The SDK is pinned to `@daytonaio/sdk@0.151.0` to match the original Daytona version; registry reports this SDK version deprecated. The choice should be reviewed separately before upgrading the provider.
- `DAYTONA_API_URL` and `DAYTONA_TARGET` enable the provider; `DAYTONA_API_KEY` additionally enables managed execution. Optional `DAYTONA_SNAPSHOT_PYTHON`, `DAYTONA_SNAPSHOT_NODE`, `DAYTONA_IMAGE_PYTHON`, `DAYTONA_IMAGE_NODE` and the original Python-only snapshot/image variables select the configured sandbox. Absent configuration yields unavailable capability, not a simulated result.
- Original managed-first and authoritative pre-run 429 BYOK fallback; no retry when an execution outcome is uncertain. Real board membership and account fence, exact origin, bounded input/output and concurrency, cancellation checks, SDK timeouts, cleanup; no new MCP tool exposing code execution. Session-scoped optional key storage is opt-in and account separated.
- The original confirmation interface is used with explicit account-specific standing approval available, off by default; the code tool is unavailable offline and when not configured. EN and RU copy included.

## Verified locally

Five parallel gpt-6-luna low exact-copy source workers; correction packets for test storage, TypeScript and lint; browser packet and explicit hidden CI file correction. Integrator checked every authored/output file hash, generated the lockfile, ran frozen install and performed all verification. Workers made no independent design decisions, builds, tests, commits or pushes.

- 10/10 frontend interpreter tests and 5/5 server provider-port tests; frontend and server TypeScript, targeted ESLint, SDK import and frozen workspace install passed. The first run exposed a missing test localStorage fixture, two lint errors and exact-optional-property typing; the corrected run passed.
- Actual local browser on the MacBook, exit 0, `NATIVE_CODE_PASS`. [Evidence](evidence/native-code-result.json): real Jazz session, account mismatch rejects GET/POST (403), unavailable real endpoint (503), controlled capability and model/execution fixtures, actual confirmation denial with zero execution requests, approved calculation, timeout, managed quota (429) then BYOK fallback, transcript after reload and remembered-key forget. All provider credentials are synthetic fixture values. No real Daytona execution or live model inference occurred.
- CI registers `native-code` as a new browser journey; all previous 48 registrations remain. Hosted checks on this candidate are not yet verified.

## Remaining acceptance

Keep #120 open until the configured live provider and final hosted gates are verified. The provider-port tests exercise errors, cleanup and cancellation; a controlled browser execution does not establish real provider availability, timeout/cleanup behavior or provider billing. This is native assistant execution, not #54 persistent code-note execution. No arbitrary host execution through MCP is added. Existing issue #57 remains open for its broader parity scope.
