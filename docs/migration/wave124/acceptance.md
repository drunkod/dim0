# Wave 124 - nested PDF caption/body adoption and standalone offline Sheet page

Scoped implementation of [#112](https://github.com/drunkod/dim0/issues/112) and [#113](https://github.com/drunkod/dim0/issues/113). Both installed journeys and the strict authority audit passed.

Pinned base: b48886971042062135129970e757dbd03f74d154. Tested source/fixture Git tree before adding observed evidence: 7974faa67c56be0ab84bbe023147516b73a3cf5e.

## Exact Typewriter execution

Ten GPT-6-Luna-low workspace-write workers, five per issue, exited 0. The integrator authored all final bytes before dispatch. All 22 exclusively owned paths and SHA-256 hashes were independently compared with their isolated outputs and pinned baseline; no extra output or deletion. See [handoffs](handoffs/) and [verification](verification.json). Worker 09's first shell invocation was rejected because launch.sh was not executable; the documented bash invocation succeeded. No worker was given independent design, tests or Git actions.

## #112: one existing nested note in a folder/PDF promotion

Extend the shared folderDocumentTextTailIds validator and use it in both native promotion and server reconciliation. Reuse existing ordinary-note, caption/label metadata and body validators; allow caption-only or caption and body on one immutable participant. The participant remains pinned even after text returns to the original. Reject changes to a second participant, parent graph, document/PDF sidecar, label metadata, invalid captions, asset references and stale versions. No promotion wire, request identity, receipt, registry schema or final CAS change. Existing body-only frozen requests remain replayable.

[Wave123 example](../wave123/acceptance.md) and [nested title examples](../../../../webui/src/features/board/jazz/jazz-adoption-nested-title.test.ts). Real server regression exercises prior body tail, caption-only version 3 and combined version 4, stale-pair rejection and receipt replay; PDF version 1 and page-two citation unchanged.

## #113: existing direct Sheet leaf page, one standalone body draft

In the downloaded private board, navigate an existing root Sheet to its direct off-scene Sheet pages, using the existing offline route and original sheetParentId. Do not treat child pages as board-layer geometry. Admit an existing leaf Sheet page's plain Markdown body only; no page creation, deletion, move, title, size, asset or subpage directive editing. Restrict to one pending entry per page. Reuse the Markdown journal with an optional immutable Sheet-parent marker and exact downloaded capture checked in the same journal transaction. No IndexedDB database version or new store. Bind the original subject/account/board/entity/parent and version, verify them and the live editable role before dispatch, and verify deterministic receipt/event identifiers, actor, body, parent and version before acknowledgement. Retain the original request on unknown outcome or verified access loss; changed/missing relationship blocks dispatch and leaves a recoverable conflict. No automatic rebase for this draft. Existing unrelated folder and ordinary-note journal paths remain intact.

[Wave116 folder receipt/restart example](../wave116/acceptance.md), [existing Sheet child parity example](../../../../integrations/patchboard/apps/web/test/helpers/sheet-child-parity-proof.mjs). Both storage engines and a real IndexedDB close/reopen are covered by 17 focused Sheet cases; authority and relation checks do not claim a new server-side parent-CAS primitive.

## Qualification

- Frontend: 845 passed, 1 pre-existing skip, 32 files.
- Server: 62 passed, 0 failed. Both TypeScript checks and changed-file ESLint exit 0.
- One shared installed Helium build and run, exit 0:
  `node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --helium --wave124-folder-pdf-text-sheet-page`
- [Offline Sheet](evidence/wave124-offline-sheet-page-result.json): real offline UI edit, immutable journal retained after cold profile restart, zero offline/extra mutations, exactly one canonical patch, page v1 to v2, original Sheet parent identical, independent read-only Viewer MCP and actual Sheet page reload.
- [Held caption and body edit](evidence/wave124-held-edit-result.json), [raster PDF](evidence/wave124-local-raster-result.json), [local capture](evidence/wave124-local-capture-result.json), [PDF promotion](evidence/wave124-folder-pdf-text-result.json): actual caption and body edits while initial acknowledgement held; initial and reconciliation acknowledgements lost, exact frozen replay after cold profile restart, one note version increment to 2, original PDF document v1, unchanged hierarchy and private transcript; independent MCP Viewer finds original page-two citation and both edited fields. Private thread access denied to Viewer.
- [Strict authority audit](evidence/wave124-authority-result.json): zero unexpected legacy calls, one canonical patch, three initial adoption requests, two tail requests, one final verification, no assistant-web or interpreter POST.
- [Machine-readable results](acceptance-results.json).

## Delivery and limits

PR #242 merged after exact-head 72/72 hosted success and CLEAN merge status. Main aa01d298d28b94d318f5e22984f09f46aeccb198 tree matches the tested #242 head. #243 retargeted to main. New implementation stays in its own draft stacked on #248. Hosted CI and dependency merges remain mandatory. OCR and model results used controlled disposable upstreams, not live inference; live OCR/Tavily qualification and broader issue scope remain outstanding. No issue closure is implied.
