# #397 — supported Mac queue-rank acceptance evidence (23 Dec 2026)

This is a documentation-only receipt of the owner's direct 18:21 (UTC+05) report. It is not a new local run by this Dot and it does not advance the tested source branch. Exact Git identity was independently checked via repository readback; raw execution log, full emitted asset digest and screenshots were not supplied here, so no additional assertions about those are made.

## Queue-rank E2E — exact tested source

| Item | Exact value |
| --- | --- |
| Tested commit | `b50b83de48336d22aca01a1223f7e06bf224bdd6` |
| Tested tree | `039d1f3f7a5f32952835eb4bdc01e4d3a2b42a1e` |
| Tested branch | `research/queue-rank-stale-save-e2e-886daa6-20261223` |
| Direct common base | `886daa6fe2871e5a28b571da653351f74c947635` |
| Source diff | +2 commits / behind 0; one file, +6/−1 |
| Test entry | `webui/e2e/community-preview-rank-mac.mjs`, blob `d8c69d4b78673b7d4b57722d848c08346946cc34` |
| Runtime | Mac, Node 22.23.1, owner's isolated synthetic fixture |
| Reported result | 10 checks, exit 0, errors=[] (PASS) |

Owner-confirmed observations: independent external v4 update disables Save; unsaved rank 7 remains; no additional write or reload, Viewer writes 0. Real conflict/revoke/rejoin, RU keyboard menu and zero private-host polling also pass. The intended external fixture update is separate from the stale Organizer UI write count. Other ID/version/Markdown/rank checks remain the existing script contract. The full command-line transcript was not provided; the entry point is the exact script above. This result replaces the earlier UNRUN status **only** for this b50b83de queue-rank test branch.

## Separate supported base evidence

Exact base: `886daa6fe2871e5a28b571da653351f74c947635`, tree `93a883d9a305e7723f3f4e8097286af7ad6a151d`. Owner reports Mac Node 22.23.1:
- 17 WebUI files, 110/110 tests;
- separate invite transition 1/1;
- TSC PASS;
- Vite production build PASS;
- ordinary authoring browser flow 19/19.

These counts are scope-specific, non-additive, and not a test of a future merged candidate. The earlier exact d4c22da screenshots are distinct evidence; do not attach them to a newer SHA. No private/personal acceptance follows from an ordinary browser PASS or zero private polling.

## Unchanged private case

Separate acceptance case `6a3b5198b5f6f41e47e9653e4e4c9b6877a9312a` (docs-only branch) remains **BLOCKED / UNRUN**: requested legacy order/hideDetails has no actual mounted Page action in this source; current verified native/MCP host is not mounted. Do not count it as a pass or merge those docs into the rank test-only branch.

No main, CI, deployment, auth, schema regeneration or live-data changes. The tested branch remains at b50b83de; this receipt is on a separate evidence branch.
