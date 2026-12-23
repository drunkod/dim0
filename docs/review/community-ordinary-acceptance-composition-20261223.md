# #397 ordinary acceptance composition, 23 December

Source base: `4dab136b01748c07a28e444967ced1bc77f4fb2c`. New source composition: `fa7fb9b583feb3aa380fe885730579237af693c0`, tree `fe482efde870ad36fd8cfb6090608c68b17faf4b`. Six exact postimages from the four independent published drafts, no changes to their contents. All original file modes retained; new document 100644.

| File | Source commit | Exact blob in composition |
| --- | --- | --- |
| `webui/Dockerfile` | `9c03836c0d04d2ad608309ee22bf9ab3e5d7502e` | `f2cc7b781601ea5f8291f6e3b46825e78b06808f` |
| `scripts/check-community-private-page.sh` | `13ae63cc135643c907c3c2de938a9343168c41e7` | `3aa486a5aefd129394b21ad0028ac75092729c2b` |
| `docs/review/community-ordinary-supported-runner-20261223.md` | `e4e2347d5fcbd0de9d18b25dbefa7cccb1b19eda` | `da63a3b3ee4b74f22c0d586cc48cfdd3bd09251f` |
| `integrations/patchboard/apps/server/src/board-server-disposal.ts` | `48268bfac1b9659a0c05fc0f8ae0c6cbd7abfce4` | `951ca2bfd704ff262cbebba59c2c618e3f3dc412` |
| `integrations/patchboard/apps/server/src/http-server.ts` | `48268bfac1b9659a0c05fc0f8ae0c6cbd7abfce4` | `38be8694d5bdd48064974818a6f0a838c5eed6b9` |
| `integrations/patchboard/apps/server/test/board-server-disposal.test.ts` | `48268bfac1b9659a0c05fc0f8ae0c6cbd7abfce4` | `a316c0a338ff5f51f17dcc4371b796c4a727dc4a` |

## Frozen ordinary runner inputs (exact Git blobs)

- `.nvmrc`: `209e3ef4b6247ce746048d5711befda46206d235`
- `webui/package.json`: `8ab5051228ed324ba9ca2567035756219dd2ebde`
- `webui/package-lock.json`: `df63b474cfaf60d357ad00e0e1f309c3b0392bd8`
- `integrations/patchboard/package.json`: `6663ff01fb02eacc439db8dda5bbef4ab0c67072`
- `integrations/patchboard/pnpm-lock.yaml`: `8ba1b581dfd073428f7d08e0fd4cdf3959cd2503`
- `integrations/patchboard/apps/server/package.json`: `65e8a307ce49d59afc52d998db2019eae83c7d90`
- `webui/vitest.config.ts`: `f314a38ff9647e327ec82edd2e2c3299a58fc0f7`
- `webui/tsconfig.app.json`: `96f77a2039c75e5ebacabec884f439575afca479`

See [supported runner contract](community-ordinary-supported-runner-20261223.md): React WebUI needs Node 22.13+ in 22.x, Patchboard server Jazz >=22.18, full Patchboard web graph >=22.19 on Node22. Select a prepared 22.x >=22.19 runner with matching locked npm/pnpm 12.11.2 workspace dependencies and native platform artifacts; no new install, lock regeneration, or global substitution for this acceptance. The owner subsequently confirmed a supported Mac Node 22.23.1 runner for the exact reconstructed acceptance tree below. Build-only server typecheck and separate WebUI build remain separate evidence.

## Executed evidence, scoped to the tested source only

- [4dab136 L24Q](https://github.com/drunkod/dim0/commit/4dab136b01748c07a28e444967ced1bc77f4fb2c) records the owner's **50/50** focused Vitest and corrected-layout app TSC exit 0 on reconstructed exact `d4c22da48159b91edc2e90859a4e4c76fc68fe0e` WebUI, Node 24.24.0 diagnostic (outside the WebUI manifest).
- The owner confirmed **7/7** listener-free L25H pure cleanup cases and strict server TSC exit 0 on exact `48268bfac1b9659a0c05fc0f8ae0c6cbd7abfce4`, Node24 diagnostic. No listener was launched. The earlier independent source reviewer did not execute those tests.
- Initial composition review of `fa7fb9b583feb3aa380fe885730579237af693c0` checked six exact postimages and 12 named local WebUI test paths without execution. The `webui` case performs a local executable check then explicit Vitest selection; it does not start a server or private runtime.

### Mac supported-runtime acceptance — 23 December, 18:21 (owner report)

Tested candidate: [`4d2228499e674d039084d32c713a021952768504`](https://github.com/drunkod/dim0/commit/4d2228499e674d039084d32c713a021952768504), exact Git tree `9f149d28d5532eafea1bcb21fa5049e02fd3a1cb`. The owner reconstructed the candidate files from the exact GitHub blobs in a temporary Mac worktree and verified that the aggregate tree matched this GitHub tree exactly. The temporary worktree's Git HEAD remained the base `4dab136b01748c07a28e444967ced1bc77f4fb2c`; therefore the verified reconstructed tree, not the HEAD label, identifies the tested source. The remote commit-to-tree identity was independently checked against GitHub.

Runtime: **Node 22.23.1**, within the supported Node 22.x graph. The owner reported these completed local results:

| Gate | Result |
| --- | --- |
| Official named WebUI gate, 12 test files | **63/63 PASS** |
| Backend fixture gate | **105/105 PASS** |
| `integrations/patchboard/apps/server/test/board-server-disposal.test.ts` (new disposal/startup cleanup suite) | **7/7 PASS** |

These are separate gate counts, not a summed count of distinct tests. No Docker image build or CI was run. No current-candidate production build, independent full TypeScript check, or browser/screenshot acceptance on this tree is claimed by this receipt. The raw Mac transcripts are not included here; these are the owner's exact reported results, not an independent rerun. Browser evidence on `d4c22da` remains bound to that source, not `4d22284` or later compositions.

## Independent Peter UI line

`6dd9eb02acd4d752976349b2a502051b6f649415` is a sibling descendant of d4c22da (+3 commits, 9 WebUI paths), not part of this source composition. It intersects none of its six files. Do not copy its older L24Q doc over the current diagnostic report. Its reported source V8 RED→GREEN is not a repository Node, React, TSC, or browser run.

At the original source-only review, four additional ordinary Vitest scenarios on Peter's exact `6dd9eb0` candidate were **unrun**, not known failures:
- `src/features/board/community-page/community-page-surface-chronicle-loading.test.tsx` — shows the current Schedule on Page and Applet;
- `src/features/board/community-page/queue-rank-editor.test.tsx` — disables a known stale render (not in the 12-file named gate; use separate targeted ordinary test);
- `src/features/board/community-page/schedule-display.test.tsx` — names the schedule time group (does not supersede the earlier DST range test);
- `src/features/board/harness/node-types/applet/community-page-card.test.tsx` — localizes the deferred Community card.

The owner later reported a separate supported Mac run on Peter's descendant `886daa6fe2871e5a28b571da653351f74c947635`: 110/110 WebUI tests, 1/1 invite-transition test, TypeScript and production build PASS. This is not a run of `6dd9eb0`, `4d22284`, or a later combined candidate. These paths match ordinary Vitest source discovery. One additional .mjs fixture in Peter's separate client lane is outside ordinary Vitest source discovery and this packet; owner must retain it in its own test plan. No private runtime or client authority is being accepted.

## Next release gate

On a selected exact combined source and supported runner, record the clean SHA, toolchain, lock-matched dependency state, exact command/exit/log digest and full sorted dist relative-path/byte-size/SHA-256 list including service worker and mini-app assets. The Vite entry hash or Workbox precache count cannot establish total artifact identity. Do not count historical diagnostics as current release approval, or screenshots from another SHA as current acceptance. The chief architect owns actual ordinary browser screenshots. No CI, deployment, production data or rights changes in this package.
