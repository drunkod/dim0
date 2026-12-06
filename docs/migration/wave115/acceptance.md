# Wave 115 — authenticated local configured search

Pinned parent: `5b97ce58be82438240ea67592f8edb4f6e836e5a` (#240). Release order #237 → #238 → #239 → #240 → this candidate. See [release ancestry](release-ancestry.md) and [timestamped-by-commit acceptance evidence](acceptance-results.json) for the observed queue snapshot.

## Implementation and contract (#119)

The local browser composer discovers one configured provider, Tavily, through the existing authenticated Jazz web route. Availability requires a verified current session, matching canonical account and subject, online browser transport, and explicit server configuration: `SASH_AI_LOCAL_TAVILY_SEARCH=1` plus `TAVILY_API_KEY` supplied to the server through its normal secret configuration. Default disabled; no credentials included in the repository. This is an operator-authorized deployment-funded lane, not implemented subscription metering. The provider quota is preserved. The run UUID correlates a turn; it is not itself authentication or billing admission. Existing unmarked synced/global routes are unchanged.

The dedicated header lane accepts only capability GET and Tavily search POST, rejects personal-key headers, validates the actor and UUID, and reuses the bounded canonical search route. No new server board, fake board ID, legacy database, or document mutation is introduced. The originating local board/chat/assistant-message context stays on the client and is checked with current account and scope before dispatch and after response. Existing confirmation handling is reused. Direct Parallel, supported desktop personal-key paths, local notes and local documents remain available as before. Browser URL fetch and code execution remain unavailable. Settings distinguish verified configured availability from a saved personal key, and do not claim provider health. No fallback or automatic transport retry is added.

Source and examples: [#119](https://github.com/drunkod/dim0/issues/119), [canonical Jazz web tools](../../../webui/src/features/agent/jazz/jazz-web-services.ts), [prior local execution proof](../wave114-release/acceptance.md), and the ten exact [worker packets](handoffs/).

## Independent acceptance

- 10/10 GPT-6 Luna-low Codex executions exited successfully, 19 exact files verified against authored SHA-256 manifests. Workers only copied prescribed bytes. The integrator independently checked the full diff, tests and publication. See [verification](verification.json).
- 42/42 focused frontend tests (6 files); 10/10 server tests; application and server TypeScript checks and targeted lint passed. All eight recorded test/typecheck/lint/browser exit codes are zero. No assertion that the entire monorepo suite was run.
- One installed Helium browser build/rehearsal passed: actual local document picker and reopen; actual settings; unsupported provider with saved key omitted; denied Tavily turn dispatched zero requests; approved turn made one canonical scoped POST and displayed the exact source citation; quota turn made one POST returning 429. Controlled upstream, not live Tavily. Zero unexpected legacy requests, no legacy business services launched, no other execution requests, and local document preserved. Reused earlier PDF availability, interpreter and offline recovery evidence rather than rerunning those rehearsals. The older execution observer now counts canonical read-only capability GETs separately while still forbidding unexpected execution and legacy requests. Full evidence in [acceptance-results.json](acceptance-results.json).

## Remaining work, not issue closure

[#124](https://github.com/drunkod/dim0/issues/124): [browser-local parser contract](local-pdf-contract.md) and [future two-page raster fixture](../../../integrations/patchboard/apps/web/test/helpers/wave115-local-raster-future-proof.mjs) are prepared, not implemented or executed. Live OCR requires an authorized Mistral configuration. Do not equate fixture readiness with OCR/citation parity. The current local document path does not yet have page-level metadata.

[#113](https://github.com/drunkod/dim0/issues/113): [offline closeout review](offline-closeout-review.md) links the six-order proof and identifies the next source-visible gap: atomic title+body draft combined with folder move/resize. No additional journal mutation or qualification was undertaken.

[#110](https://github.com/drunkod/dim0/issues/110): strict audit is zero unexpected legacy traffic for this rehearsal, not proof for every feature. Live provider health, subscription accounting, authenticated browser PDF parsing, remaining URL-fetch/interpreter contracts, and broader offline flows remain open. No issue is closed solely on this scoped result. Hosted checks on this candidate must qualify before promotion.
