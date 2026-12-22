# Read-only adapter for an injected Personal Page source

Readiness reference: [the server checkpoint 1ff5153e](https://github.com/drunkod/dim0/commit/1ff5153e2c67175e8259d7471f986591377a94ef).
This is an isolated client candidate, not an installed HTTP, Jazz, or OAuth
provider. The published checkpoint has no browser Page mount.

Apply the prior presenter and host patches first in a disposable integrating
checkout, then `WAVE9-PRIVATE-PAGE-READ-SOURCE.patch`. On an existing Node 24:

    PRIVATE_PAGE_READ_SOURCE=webui/src/features/board/community-page/jazz-personal-page-read-source.ts node --test /path/to/PRIVATE-PAGE-READ-SOURCE-QA.test.mjs

The caller supplies a single already admitted and scoped port and an opaque
authority revision. The adapter opens an addressed watch before the initial
confirmed read, uses only one in-flight read and coalesces pending hints into
one more read. A hint is never applied as rules or treated as a receipt. A
plain read error emits neutral state without retiring the watch, so the next
hint can recover. Closing or EOF aborts in-flight work and fences late
callbacks; EOF is not proof of OAuth Disconnect. There is no automatic retry
loop, grant handling, endpoint, credential access, or Save here. The future
provider must set a bounded transport lifetime and must not run a second
watch in parallel with the archived bridge for the same scope.

A non-null cached bridge snapshot alone is insufficient: the port must
return a freshly confirmed scoped read, with the normal version/epoch
validation at its own boundary. Only trusted, exact shared block/entity/version
markers may accompany it. No marker means no description hiding. Required
location, time, IDs, official rank, Applet and other views stay untouched.

Independent synthetic Node QA: 7/7, with three negative controls caught
(5/7 with late-read guard removed, 6/7 without trailing read, and 6/7 with
ordinary read errors made terminal). Direct rerun on the exact archived
source: 7/7. No actual HTTP/Jazz/OAuth/browser integration was exercised.
Previous client presenter → host → React QA patches passed apply-check on
1ff5153e. A mounted provider, confirmed marker source and supported
same-origin synthetic passkey browser runner remain gates.

- Adapter SHA-256: `ee8f6cf411b529057aa1cc9710b15177834e387f392a1d2a6828c9644db884b8`
- Tests SHA-256: `9ef100a78b1482a2dcc454edc379c9fadc7f855182b9bd70ec8af6feb3a58530`
