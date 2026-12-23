# DIM0 #397 — mounted ordinary Board / personal Page OAuth coexistence gate

**Status: test-only contract prepared; not run.** The previous independently
verified pre-mount baseline is `c66ec47d7a346a01a26613d8105fbe8f1136f4c5`,
exit 0, 101.65 s; exact tool names and role evidence:
[legacy-mcp-baseline-c66ec47.json](legacy-mcp-baseline-c66ec47.json).
Its original fixture SHA belongs to that run, not the new optional code below.

Until the native owner publishes a real integrated Page OAuth mount, do not
supply made-up routes, selectors or tokens. Use the same reviewed Page contract
as `docs/review/personal-page-e2e-mac/contract.template.json` once filled from
actual mounted source: exact `mcpResourcePath`, `consentPath`, explicit Board and
Page selector labels, approve button, read/save tool names, and isolated
Boolean fixture flags. Null fields fail closed. Only test-feature Boolean
overrides are accepted; test store, origin, listener and credentials cannot
be replaced by the contract.

## Sequential run after the mount is reviewed

Use a fresh disposable checkout at the exact combined commit, with the
existing pinned source-compatible dependency donor and no downloads.
No live accounts, external ChatGPT connector, or production endpoints.

```sh
DIM0_QA_DEV=1 \
DIM0_QA_PROJECT="$PWD" DIM0_QA_BACKEND="$PWD" \
DIM0_QA_CHROMIUM=/absolute/path/to/installed/chromium \
DIM0_QA_PAGE_CONTRACT=/absolute/path/to/reviewed-mounted-contract.json \
DIM0_QA_EVIDENCE=/new/private/evidence \
node webui/e2e/community-legacy-mcp-baseline-mac.mjs
```

Omit `DIM0_QA_PAGE_CONTRACT` for the previous disabled-Page path; that mode
continues to require Page scope absent. The mounted mode does **not** make
any feature available by itself: actual server and frontend code must mount it.

## Acceptance

1. Official SDK discovery from actual RFC 9728/8414 resource; issuer and all
   endpoints same loopback origin. Both resources match their advertised
   resource identities. If resource paths are distinct, require each resource
   metadata to advertise its own scope family, not the other. If paths are
   identical, require the issuer to advertise all three scopes and assert
   resource-scope metadata if present.
2. Actual legacy DCR/S256/explicit Board consent with disposable passkeys;
   Viewer read inventory matches exact 12 golden names, Viewer and Editor
   read/write match exact 34. Existing Viewer write/other-board refusal and
   non-owner Editor v1→v2 shared change preserved.
3. Same signed-in Viewer explicitly consents to the canonical fixture Page
   through the actual reviewed UI and verified provider marker. Only
   `page:personalize` in minted token, exact issuer/audience and distinct grant
   lineage. No new Board scope. Both credentials remain concurrently active;
   legacy names unchanged after Page consent, Page names exactly the two
   reviewed tools. Cross-family invocations cannot use Board read/write or
   Personal Page read. No Page Save is executed.
4. Distinct resource paths: actually pass each bearer to the other resource
   via official SDK, require 401/403/authorization denial (not a timeout).
   Same path: verify exact minted audience and cross-family tool absence;
   additionally request an unapproved same-origin resource in real Page
   authorization and require explicit OAuth refusal. Regardless of mode,
   a mixed Page+Board request must be refused at DCR, authorization or
   explicit consent before any usable code is minted. No error/timeout
   alone counts as success: record the recognized OAuth error/location.
5. Existing shared Board note unchanged throughout Page consent/negative
   checks. No token, user ID, code, secret or private data in summary.

The existing full Page acceptance runner owns actual Save/Reset/Watch,
Disconnect, CAS/retry and multiple Viewer state. This gate intentionally
does not repeat them. A green coexistence gate is necessary but not
sufficient to enable Page; keep #397 open until the combined full gate passes.
