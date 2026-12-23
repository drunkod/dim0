# DIM0 private Page acceptance, candidate 19ba1809

**Scope:** test-only increment on base `19ba1809d2c623415b4428cec59b14aafe153a2b`.
No production feature enabled or storage/auth implementation changed. Do not mark
native personal Page accepted on these fixture results. The native Page provider
and browser source are not mounted on this base.

## Run separately with existing pinned tools

- `bash scripts/check-community-private-page.sh fixtures` — Node 24 with TS transform,
  actual provider, write fence, consent/refresh helpers and HTTP/watch source; SQL
  in real disposable SQLite, Jazz and credential proof **fixtures**. No real Jazz,
  OAuth token issuance or browser. A red test blocks the sprint.
- `bash scripts/check-community-private-page.sh webui` — existing frozen WebUI deps,
  test-only component and projection coverage. Do not install a second copy.
- `DIM0_QA_PROJECT=$PWD DIM0_QA_BACKEND=/exact/backend-with-deps DIM0_QA_CHROMIUM=/existing/chromium DIM0_QA_EVIDENCE=/new/private/evidence bash scripts/check-community-private-page.sh native-board`
  — existing native loopback Jazz/Better Auth browser runner, now with three
  synthetic accounts (Organizer, Viewer A and Viewer B) plus second Organizer
  context. It uses actual Board creation and invitation UI/API, Page, Applet,
  membership remove/re-invite and rank conflict. No working board/account.
  The supplied backend must match candidate integration tree; build must come
  from exact candidate; inspect evidence summary SHA. No private MCP Save tested.

## New red release gate: stale personal CAS -> Disconnect

On exact 19ba1809, the existing provider fixture is extended by two scenarios.
A hide/reset two-viewer test passed: same private version/epoch, B default rules,
and untouched shared board/canvas/configuration/lifetime records. Applet display
itself is covered by separate WebUI/browser lanes, not this storage fixture.

The stale second tab test reproduced: A already saved v1, stale command expected
v0; no new setting or receipt was written, but actual provider returned
`{"kind":"unknown"}` and retained one SQLite lease. Actual
`disconnectAfterMcpWritesDrain` returned `GrantDrainPending: WRITE_DRAIN_PENDING`;
grant version remained 1 and revoked_at_ms null. This fails the new test
intentionally. Fix only a definitely non-staged/rejected attempt, not unknown
transport/commit outcomes. The native write-fence owner should fix it and rerun.

## Exact mounted native private-Page gate (not yet executed)

Require a fresh, **single exact combined SHA** and a disposable loopback native
Jazz/Better Auth runtime. Use browser profiles with virtual passkeys; actual
OAuth consent, access token, MCP tool and first-party browser read/watch. Never
use a fixture-only header, raw page token in localStorage, or fabricated write.
Each expected observation needs real HTTP/MCP receipt, DOM and storage evidence.

| Step | Required actual assertion |
|---|---|
| Organizer board setup | Three distinct accounts; same board; verified Viewer memberships; same canonical Page/lifetime; two timed schedule events with required meeting place/time and explicit versioned optional description; one bound Applet; separate queue with sparse ranks 2/7. |
| Baseline | Organizer Board authoring visible; all full Pages no visible Board config/editor/rank/preview controls globally; Viewer Board has no authoring. Applet checker only inside preview (Board controls elsewhere legal). All parties see exact shared entity IDs, versions, text and optional slot. |
| A hide | Explicit original Page-only OAuth consent, scope `page:personalize` (optional offline metadata only); ordinary Board write denied. Use actual MCP Save with current expectedVersion and immutable requestId. A Page updates via separately confirmed addressed GET/watch, no reload; optional description removed ONLY for exact trusted shared entity revision. Required meeting place/time remain. B Page, Organizer and Applet unchanged; canvas entity hashes/versions and queue numbers unchanged. |
| A reset | Actual MCP command resets rules against current version; confirmed read shows next version and optional text returns. Reload/out-and-back retains result. B unchanged; no Board write. |
| Race/retry | Two A tabs read same version; first Save confirmed; stale second rejects with no new lease/receipt or overwrite; exact replay and conflicting request ID tested; transport lost response remains unknown until authoritative witness confirms. Disable network only in private synthetic browser; recovery never treats SSE hint/EOF as receipt or grant. |
| Re-invite | Remove A membership through organizer then ordinary read deny and Page clears; B/Applet retain data. Re-invite same account with new membership UUID and fresh OAuth consent; old grant denied, default version/epoch only, old personal settings and request token not applied. |
| Disconnect/reconnect | After stale CAS and after confirmed save, actual OAuth Disconnect receipt committed; old bearer invalid, A stream closes without affecting B. Browser independently re-admits first-party read on new authority revision; no use of revoked grant or raw bearer. Test access/refresh after revocation and simultaneous approved/pending write through actual native provider. |
| Locale/semantic parity | EN/RU controls and labels (issue #425); sparse official queue ranks stable (issue #429); description controls cannot reorder queue identity. |

A synthetic or component test is useful but does not close this gate. A deliberate
read-only pilot must reject unmounted Save and must never be reported as ready.
Record actual candidate manifest, source commit, tool versions, fixture roles,
exact authorized operations and redacted receipt/event/DOM evidence.
