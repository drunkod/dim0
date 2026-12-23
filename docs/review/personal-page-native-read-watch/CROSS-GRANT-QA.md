# Cross-grant and response-boundary QA (test-only)

Base: `da84d0b69bc93d3e441cef80b212754e4828b420`; the active native code
is the same as `06f232a77de37fcec7ed543483aa4dcfdde04c92`.
The vendor/native standalone Read/Watch proof in README is not re-run here;
these two independent regressions use existing lightweight fixtures, actual
Page provider/HTTP/Node code, and disposable real SQLite for the late revoke.
No dependency install, production mount, OAuth token, browser cookie, or Save.

Run from an exact candidate checkout with this patch applied:

```sh
node --experimental-transform-types --test \
  integrations/patchboard/apps/server/src/community-view/verified-page-read-pilot-host.test.mjs \
  integrations/patchboard/apps/server/src/community-view/private-demo-page-entry.test.ts
```

Observed Node v24.24: 14 passed, 1 new release gate intentionally red.

## Independent grant identities, same private context — PASS

Two verified grants with different IDs/clients but same subject, account,
board, canonical Page, lifetime and membership epoch map to the same settings
row. A third grant for Viewer B maps to another row. Both same-context streams
receive initial v1, B v3. A hint addressed to the first grant alone is correctly
ignored by the second and B, even when passed to their observers; only the
first read occurs. Readdress the hint to the second *already admitted* watch
and it receives v2, no B wakeup. Terminal addressed to the first grant closes
only its stream; that old grant's GET is denied while the second grant's GET
and subsequent v3 signal remain valid, and B's v4 still works independently.

The production adapter must derive the shared personal settings row key from
trusted canonical account/board/Page/lifetime/epoch and fan out only to matching
currently authorized watches using each watch's own complete address. Never
forward the MCP caller's grant ID as browser authority; never equate UI root ID
with canonical Page or send settings on hints. The standalone published native
fixture subscribes by settings row identity and uses each bound address, but
only handles synthetic bearer grants, not a first-party authenticated browser
session. That browser authority and actual publisher are separate integration
gates. Cookie-only browser requests are not admitted by the current bearer
proof and must not obtain the MCP bearer from localStorage or UI.

## Buffered Node GET after committed revoke — RED

The current Fetch Read checks the grant one last time, creates Response.json,
then Node's private-demo adapter awaits the body reader and sends the bytes.
An actual SQLite revoke receipt was committed in that interval:
```json
{"checks":4,"sentBeforeRevoke":false,"receipt":{"id":"fixture-ref","committedVersion":2},"responseStatus":200,"privateRulesSent":true}
```
The next GET is correctly 404. The first 200 still sends a private snapshot
when the socket had not sent any headers before the committed revoke. This
violates the live-through-transmission boundary; already transmitted network
bytes cannot be recalled. Do not mask the red test or treat release of the
Fetch Response object as an HTTP send. Carry exact server-issued grant identity
to the Node emission boundary and make the last live check synchronous with
header/body handoff; avoid re-selecting current Page from external fields.
Also evaluate final SSE hint handoff under backpressure: hints are not rules or
receipts, but the client must drop old authority on rotation/terminal.

## Explicit non-proofs

The active issuer/bearer pilot is intentionally online-only:
`page:personalize` singleton, no refresh/opaque tokens. The source refresh
boundary is a separate unmounted decision; a native refresh+Disconnect race
and final provider token write still require a mounted supported profile.
The live sidecar checks original session creation/revocation on every new
read/hint, but an idle Watch without a hint needs a reliable terminal hook
or bounded liveness checking; EOF alone is not proof of committed Disconnect.
Do not infer any connected-apps success from those isolated tests.
