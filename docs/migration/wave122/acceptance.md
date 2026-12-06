# Wave 122 - folder PDF note-body reconciliation and configured local link preview

Status: production changes and focused regression tests passed; installed acceptance NOT RUN. Keep draft and do not merge on this evidence alone.

Pinned parent: 060265764e1397a5cea86f07cb9276b04602eec5 (#247).

## Contract and implementation

References: [#112](https://github.com/drunkod/dim0/issues/112), [#119](https://github.com/drunkod/dim0/issues/119), [Wave 121](../wave121/acceptance.md), [Wave 120](../wave120/acceptance.md), and the Wave85 nested-hierarchy reconciliation proof.

- Initial folder/PDF capture admission remains unchanged. A new shared body-tail validator admits only one existing ordinary folder-nested note participant, retaining all other fields, IDs, direct parents, folders, PDF metadata, and page-tagged document sidecars. The original captured and acknowledged snapshots must match modulo the allowed Markdown field and version. Once acknowledged, only the same participant may have another body-only tail. No additions, deletion, movement, title, geometry, grouped notes, runtime notes or asset changes. The unchanged sequence-only path remains valid.
- Reuse the existing frozen local request journal, exact retry, latest receipt digest, all-row canonical checks, note revision and update transaction. Stale document, parent or note version aborts before any write or success receipt. Local CAS refuses stale sequence and keeps the later saved body recoverable. Existing root PDF and immutable folder capture semantics remain unchanged.
- For a folder PDF tail only, final read-only verification adds the exact acknowledged sequence and SHA-256 snapshot hash in paired headers, while retaining the original initial request body. The canonical verifier checks the latest receipt for the original adoption and the complete canonical snapshot and immutable document/chunk/transcript in the same serializable transaction. No-tail callers retain their previous verification wire contract.
- Local preview is separately default-off under SASH_AI_LOCAL_TAVILY_PREVIEW=1 plus configured Tavily. Reuse previewConfiguredWeb and original bounded URL validation/fixed extraction provider; local search or fetch settings do not grant preview. Verified subject/account/run headers, same-origin request, bounded strict JSON, no supplied provider key, fresh actor recheck and no fallback. This is deployment-funded admission, not production metering or proof of provider health.
- Native local turn registers preview_link only on fresh admitted online capability. Existing preview-specific consent and trust state, originating board/chat/run and account/network fence apply. Local source conversion retains exact URL, title and description in the original structured source annotation, with the original link card and citation handling.

## Executed qualification

- Eight initial GPT-6-Luna-low packets accepted byte-exact, 20 unique production/test paths. Slots 1-5 and 7-9 finished; slots 6 and 10 were not dispatched because the browser-fixture tool request was blocked. See handoffs and verification.json. No substituted executor or expanded permissions.
- Frontend 275/275 in 18 focused files, server 35/35, application and server typechecks, targeted lint and diff check passed.
- Real IndexedDB test freezes a nested body request, saves a later body, closes/reopens and retries the exact frozen request without recapturing. Stale registry CAS refuses the old sequence, retains the newer local body and page-two chunk.
- Real Jazz test: stale page, parent and note leave current rows and receipt inventory unchanged; one successful body version increment (to 2), immutable PDF version 1 and exact original page-two citation, exact receipt replay after reopen; wrong final sequence/hash and later canonical edits rejected.
- Authenticated preview route test: independently enabled capability, zero denied provider calls, one successful preview, quota 429, late actor rejection, missing key and malformed/private URL rejection. Native engine tests verify declined preview has zero POST, approved result is a structured annotation, changed account, obsolete turn, offline transition, mismatched URL and quota rejected without fallback. Existing search, fetch, PDF and transcript regression tests passed.

## Outstanding qualification

The browser-fixture preparation/dispatch request was rejected by the tool. There are no verified output packets for slots 6 or 10, no Wave122 installed run or authority audit. No live Tavily, OCR or model claim. Do not count the Wave121 installed proof as evidence for the changed Wave122 journeys. The remaining planned acceptance is described in browser-acceptance-plan.md. These are acceptance contracts, not dispatched exact implementation packets.

Keep this PR as a nonqualified draft behind #242 through #247. Do not close #112 or #119.
