# Correlating a web identity failure (#278)

**NOT_REPRODUCED.** This is instrumentation, not a fix for the historical 500.
The Dim0 web client calls `currentJazzIdentity()` after the passkey ceremony.
This traces only its `GET /patchboard-private/api/me` probe. It does not change
passkey verification, authorization, account leases, private MCP denial logs
(#31), packaged desktop probes (#346), or retry behavior.

## On recurrence

1. Rehearse on an isolated local fixture, first after signup and reload,
   then after sign-out, returning passkey sign-in and reload. The existing
   Wave 52 closeout helper records the explicit probes. It also reports
   `PRIVATE_SESSION_BROWSER_FAILURE` on 5xx, even if a passive probe fails
   before a screen becomes ready. The browser phase is captured when the
   request **starts**, not when it finishes.
2. Match the response `X-Request-Id` to a `PRIVATE_SESSION_HTTP_FAILURE`
   record on the private backend. Require the same ID, route and status;
   compare UTC timestamps and elapsed times. The server phase identifies
   the last operation reached (session lookup, deletion fence, admission,
   Jazz account mapping, identity, settlement or response). A coarse
   exception category is not a root cause. `http-response` means a returned
   5xx, not a thrown exception.
3. Signed-out `/me` can return 200 with `signedIn: false`; protected routes
   may return 401. Neither is the historical 500. The stop guard can reply
   503 before this handler. A proxy error with no matching server record is
   **unattributed**: check teardown timing rather than blaming passkeys.
4. Save only these sanitized records. Never attach raw headers, HAR files,
   URL queries, account IDs, response bodies, credentials or exception text.
   If a real cause is found, add its own regression and rerun both journeys
   before closing the issue.

From `integrations/patchboard/apps/server` with workspace dependencies:

```sh
node --import tsx --test test/private-session-probe.test.mjs
```

This disposable test injects a resolver exception and a returned 500, checks
receipt isolation and redaction, then verifies recovery. It also checks
out-of-order browser events. It does not reproduce the original incident.
