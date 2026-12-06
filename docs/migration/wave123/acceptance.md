# Wave 123 - installed acceptance for Wave 122 draft #248

**Both installed journeys and the strict authority audit passed.** This is an acceptance-only update to the same draft PR, not a new production implementation or merge claim.

Pinned production base: 5690a8855900a15e33c9102f977a42b53f38d670.
Tested source/fixture Git tree before adding observed evidence: 339fa2e98b147cb99569e37a7b3377e2f6b01246.

## Exact Typewriter execution

Ten initial GPT-6-Luna-low workspace-write packets, plus one corrective packet, completed with exit 0. Twelve unique test/evidence paths reproduced byte-for-byte; see [verification](verification.json) and [handoffs](handoffs/). No production files or dependency/lockfile sources changed. The 20 Wave122 production and focused-test paths retain their verified hashes; prior 275/275 frontend and 35/35 server tests remain applicable. See [Wave122 acceptance](../wave122/acceptance.md).

The original Wave122 browser dispatch restriction did not recur with the independently authored modular packets and documented execution interface. Its underlying cause remains unverified. A duplicate fixture local declaration was caught in preflight before dispatch. The first combined attempt stopped before frontend build because the runner supplied a misspelled OCR configuration variable. The independent startup diagnostic isolated the missing expected variable; correction 11 restored the existing variable name without weakening the fixture guard. The separate diagnostic also reported an existing pnpm hoist symlink installation warning; authentication migration and the final shared build completed successfully. No dependency changes were authorized or made in Git.

## Installed Helium qualification

Command from integrations/patchboard/apps/web:

    node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --helium --wave123-browser-qualification

Final exit 0. One successful shared build and both installed journeys in the same run. Observed result artifacts:

- [Actual preview proof](evidence/wave123-local-preview-result.json): preview-only settings, offline/online readiness, actual confirmation denial with zero requests, distinct approved conversation with exactly one authenticated canonical preview POST and exact controlled upstream response; original document and earlier messages unchanged. Structured preview result supplied the source title and description (not scripted final answer). Original approved conversation reopened, expanded its actual tool source card and showed title and description.
- [Held acknowledgement edit](evidence/wave123-held-edit-result.json), [raster PDF](evidence/wave123-local-raster-result.json), [local capture](evidence/wave123-local-capture-result.json): real nested folders, ordinary note, imported two-page image-only PDF, actual page-two search and private transcript; second-tab actual note edit durably recorded while the committed initial response was held.
- [Promotion and independent Viewer proof](evidence/wave123-folder-pdf-body-result.json): initial response lost, exact Resume Sync replay, reconciliation committed and acknowledgement lost, second cold profile restart and exact replay of both frozen bodies. Three initial POSTs, two tail POSTs, one receipt-bound final verification using actual acknowledged sequence/hash. Note version 1 to 2 with only Markdown body and version changed; other rows, parent graph, document/chunk and private conversation retained. Independent invited read-only MCP Viewer found the original document ID, page-two chunk and citation, and updated note after reload. Viewer private thread read denied.
- [Strict authority audit](evidence/wave123-authority-result.json): zero unexpected legacy requests; exact positive canonical route coverage, one preview POST and no interpreter execution or thread mutation. [Local Markdown continuity](evidence/wave111-local-document-result.json) also passed. All original runner modes remain intact.
- [First attempt startup failure](evidence/initial-startup-failure.json) retained separately; not counted as a pass.

## Remaining release gates

The exact installed scope of [#112](https://github.com/drunkod/dim0/issues/112), [#119](https://github.com/drunkod/dim0/issues/119), and [#110](https://github.com/drunkod/dim0/issues/110) is locally qualified. The preview and PDF provider upstreams and LLM were controlled disposable fixtures, not live inference or OCR. Production entitlement/metering and broader feature/authority scope remain open. No issue closure is implied.

Keep #248 in the dependency queue behind #242, #243, #244, #245, #246 and #247. Hosted checks on the final head and dependency merges remain mandatory. This report supersedes only Wave122's missing browser-acceptance status.
