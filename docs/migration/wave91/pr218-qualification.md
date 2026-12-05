# Wave 91 — PR #218 integration qualification

- Hosted PR: https://github.com/drunkod/dim0/pull/218
- Hosted failure: https://github.com/drunkod/dim0/actions/runs/47371210334/job/145174274800
- Pinned remote head: c8223e22c01c294532201427d327a9b3e0e37089.
- Qualified local candidate: af9c72837fc18abc67b3f75dc663c66aa23f55e3; tree 258cd35d81d76caf5f25e9f8c98a73ef61c879ec; local branch feat/wave91-pr218-qualification.

The three typed migration snapshot fixtures now include the additive board documentQuotaVersion default. The separate worker-test defect came from admitting all requests before the long-running cross-process scenarios; production admission expires after 60 seconds. Each independent request now receives a fresh production admission at the appropriate request boundary. Original receipts remain in the denial/replay scenarios, and the final scenario explicitly checks expired admission denial and no lease creation before fresh admission. Production authorization, TTL, wait durations and required suite were not changed.

Four architect-authored final files were reproduced by isolated gpt-6-luna low workspace-write executors. The integrator independently checked pinned baseline, exit codes, output inventory, mode, exact hashes and bytes. The first three files were already byte-identical in the later Wave 91 branch; only the fourth was transferred after exact baseline verification.

Initial Node 26 full run: schema 2/2; server 281/285, worker barrier timeout and subsequent Jazz closed errors; exit 1. Isolated Node 24 worker test 8/8 and MCP 6/6. Node 24 full run before the fixture fix: schema 2/2, server 283/285, stale admission null lease and its parent failure; exit 1. Final complete unchanged pnpm test:integration on Node 24.22.3: schema 2/2, server 285/285, MCP 6/6, zero failed/cancelled/skipped, exit 0. This qualifies the exact four-file PR candidate, not a complete rerun of the later branch or the hosted build/browser workflow.

Full logs and SHA-256 evidence: /Users/test/work/wave91-pr218-rint3ofj; evidence/pr218-qualification.json. Packet specifications and manifests in handoffs/pr218-*.

No push, hosted rerun, PR merge, draft promotion, or issue closure. Remote PR #218 still references its earlier head.
