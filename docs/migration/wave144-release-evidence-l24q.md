# DIM0 #397 release evidence — L24Q refresh

## Purpose and evidence rule

This is a documentation-only release handoff for [community-view issue #397](https://github.com/drunkod/dim0/issues/397#goal). It refreshes the isolated historical L24Q document at `2ffcd231f8bd2bcf86016a256b024edf21fcf978`; that document was not part of the current shared source. This handoff independently checks Git relationships and source changes, and records execution results supplied by the responsible leads. It does not execute or trigger CI, builds, application runtime, browser sessions, screenshots, authentication, deployment, or production data access.

A check is scoped to its exact candidate and evidence class. The numbers below are **not additive totals** or a full suite. Pure tests, disposable migration, a build, runtime acceptance, artifact digest and screenshots are separate evidence classes. None alone establishes release readiness.

## Candidate identity and source relationship

- Repository: `drunkod/dim0`.
- Exact shared source used for the evidence and direct parent of the initial refreshed documentation commit: `796f2cc97f7bda887cf6c0d771b5e09b527198dc`.
- `cbcad4a03f41648d1f523f5cc9bdacc7124167dc` is the earlier candidate with incomplete-draft preservation and native Page text wrapping.
- GitHub comparison `cbcad4a03f41648d1f523f5cc9bdacc7124167dc...9e59d42838c124e219dfc39748ac6b727c7ebfd6` is ahead 1, behind 0, with only `webui/src/features/board/community-page/view-registry.test.ts` changed. The product-source files are unchanged in that comparison; the complete Git/WebUI tree is **not identical** because the test file changes.
- GitHub comparison `9e59d42838c124e219dfc39748ac6b727c7ebfd6...796f2cc97f7bda887cf6c0d771b5e09b527198dc` is ahead 1, behind 0. L23H changes only `integrations/patchboard/apps/server/src/http-server.ts`, adds `src/board-server-disposal.ts` and `test/board-server-disposal.test.ts` under that server package. The WebUI source is unchanged in this step; the full product is not identical to the earlier Mac build.
- The full present artifact digest, WebUI tree digest, release package identity and reproducible-build record are not supplied in this handoff. No hash is inferred from related commits.

## Reported verified checks

The responsible lead/root executed the checks below and reported the results. This documentation task independently reviewed the exact Git/source relationships but did not rerun these checks. Full command transcripts, timestamps and retained log hashes are not included here.

| Exact candidate | Check | Reported result | Evidence boundary |
| --- | --- | --- | --- |
| `04284bf292393d901843ea8e73a8b3ede3350dce` | L18T extended witness migration on pinned disposable SQLite | 1/1 | Old shared, lifetime, settings, receipt and save-attempt fields/IDs preserved across reopen; evidence table remains empty. Not a user database migration or live product validation. |
| `c7d041248ba866d0d41d5a1cddde6a44c647f34f` | Pure schedule checks | 3/3 | Pure projection, not mounted shared Save or browser acceptance. |
| `cbcad4a03f41648d1f523f5cc9bdacc7124167dc` | Draft preservation and native Page wrapping focused checks | 12/12 | Component/source checks, not mobile visual acceptance. |
| `cbcad4a03f41648d1f523f5cc9bdacc7124167dc` | Strict TypeScript | Exit 0 | Reported typecheck, not a build or runtime result. |
| `9e59d42838c124e219dfc39748ac6b727c7ebfd6` | Focused pure queue tests (2 files) | 6/6, exit 0 | Queue record identity, current rank, version, replacement and removal; no live shared projection claim. |
| `796f2cc97f7bda887cf6c0d771b5e09b527198dc` | L23H pure Node disposal tests | 4/4 | Callback order, repeated/concurrent promise identity, both cleanup attempts and rejection precedence. No real server shutdown, listener or runtime claim. |
| `796f2cc97f7bda887cf6c0d771b5e09b527198dc` | Full server strict TypeScript | Exit 0 | Reported typecheck for the L23H candidate, not a build or runtime result. |

## Separate historical build evidence

The responsible root reports a **standard Mac build at exact candidate `cbcad4a03f41648d1f523f5cc9bdacc7124167dc`** after the original L24Q handoff. Reported command: `npm run build`, exit 0 in 50.46 seconds; 17,665 modules, 511 precache entries, `dist` size 33,456 KiB. Backend strict TypeScript also exited 0; optional feature flags remained in the default off state. The reported SHA-256 `36bf9e9666304f99888d46980b05e67709800e7d5d1f289d456dfad5dd2f5162` identifies the generated **`index.html` file only**, not the complete build directory, package or release artifact. The raw command transcript, timestamp and complete artifact digest are not supplied in this index. These are attributed to the actual earlier Mac candidate, not an independent rerun or a separate build of `9e59d42` or `796f2cc`. The root also reports that a later standard shared rank run was started; its outcome, mounted behavior and any resulting screenshot are unknown. No screenshot was captured or independently inspected in this documentation task.

## Release evidence status

| Evidence item | Status / limits |
| --- | --- |
| Current source identity and immediate parent | Exact GitHub comparison `9e59d42...796f2cc` was verified ahead 1, behind 0. The evidence base is the exact shared SHA above; the initial refreshed documentation was authored as a separate draft and that historical provenance remains true if later integrated. |
| Targeted test results | Reported with exact candidate and scope above; not additive or a complete inventory. |
| Current exact-candidate build and artifact | Unknown. Historical Mac `cbcad4a` build pass is separately recorded, not transferable to the full current source. |
| Runtime or two-account browser acceptance | Unknown on the present exact candidate. Neither source/pure checks nor disposable SQLite establish it. |
| Current screenshots | Unknown/not captured for this handoff. Earlier reported browser evidence for [shared supplement 408ece0](https://github.com/drunkod/dim0/blob/796f2cc97f7bda887cf6c0d771b5e09b527198dc/docs/qa/community-20261223/supplement-408ece0.json), [shared supplement 1f097ce](https://github.com/drunkod/dim0/blob/796f2cc97f7bda887cf6c0d771b5e09b527198dc/docs/qa/community-20261223/supplement-1f097ce.json), [rank c1c6d0a](https://github.com/drunkod/dim0/blob/796f2cc97f7bda887cf6c0d771b5e09b527198dc/docs/qa/community-20261223/rank-c1c6d0a.json) and the [historical runtime handoff](https://github.com/drunkod/dim0/blob/796f2cc97f7bda887cf6c0d771b5e09b527198dc/docs/qa/community-20261223/runtime.md) is in exact repository paths. These reports retain their original candidate identities; none is evidence of the current build. |
| Artifact origin/digest and full required test inventory | Unknown until complete candidate-bound commands, logs and artifacts are attached; the historical `index.html` digest above is file-specific only. |
| Release readiness | Not established. This index does not authorize or certify a release. |

## Focused combined WebUI diagnostic — exact d4c22da

This section supplements the earlier shared evidence at `796f2cc97f7bda887cf6c0d771b5e09b527198dc`. Its candidate and direct source base for this documentation draft is the combined Peter/Alex UI staging commit `d4c22da48159b91edc2e90859a4e4c76fc68fe0e`, not a release or a claim that the staging branch is merged. The earlier evidence remains historical and scoped as above.

Independent read-only GitHub comparisons establish:

- `07975da4a9818a7b0afe967ae2ced0ebe7b46a12...d4c22da48159b91edc2e90859a4e4c76fc68fe0e`: ahead 9, behind 0, exactly 13 changed files, all in WebUI.
- `b16f604701ffb6972dc52c525c2598aea3235490...d4c22da48159b91edc2e90859a4e4c76fc68fe0e`: ahead 24, behind 0, 37 changed paths, of which 17 are WebUI files.
- The combined `webui/src/features/board/community-page/participant-page.test.tsx` blob `991d215fd272a5e3f9d50b1808d77f5cd94c4eaa` contains both the Peter untitled-heading regression and the Alex shared schedule supplement-removal/timing regression. Neither is silently replaced by the other.

The responsible root reports an actual **focused local-cloud diagnostic**: archived exact `b16f604` WebUI tree (reported abbreviated tree ID `21138d6e`), applied all 17 exact final WebUI files from that complete GitHub compare, verified their Git blob identities, used an isolated temporary checkout and existing lock-matched dependencies (Vitest 4.1.11). This document independently verified the compare scope above, not the execution environment or raw logs.

| Diagnostic | Reported result on the reconstructed exact WebUI source |
| --- | --- |
| Focused Vitest, nine files | **50/50 passed**, exit 0, 6.62 s; Chronicle read, Chronicle loading surface, B4T/B6U/B7S first-save cases, participant-page, model, schedule-display and collab-status. jsdom canvas-not-implemented warnings were observed. No live browser. |
| WebUI app TypeScript | Initial check in a flat temp layout failed because relative sibling schema/source imports were missing. The root reconstructed the proper repository structure with exact unchanged imports (document-plan-limit, canvas-layout-core, canvas-adoption-nested-tail, adoption-transcript, canvas-folder-limits, Git blob identities checked), then `./node_modules/.bin/tsc -p tsconfig.app.json --noEmit` exited 0. This is the corrected-layout result, not a claim that the initial attempt passed. |

The diagnostic used Node **24.24.0**. The exact candidate's [WebUI package manifest](https://github.com/drunkod/dim0/blob/d4c22da48159b91edc2e90859a4e4c76fc68fe0e/webui/package.json) declares `engines.node: "^20 || ^22"`, so this is useful evidence for a shared development integration review, **not an official supported-runtime or release acceptance run**. Exact raw test command transcript/log digest and full artifact digest are not supplied in this index. Do not combine 50/50 with historical counts above.

Next release gate: repeat or confirm the focused checks under a declared supported Node version, then build and accept one exact combined candidate through the ordinary shared Board/Page/Applet product flow. Confirm saved shared changes propagate with unchanged entity ID, role-appropriate controls, draft recovery and long mobile text in actual browser presentation. Current combined build, live backend/host, mobile screenshot, two-account browser acceptance and external personal MCP remain unknown/not verified. No authority, deployment or release readiness follows from this diagnostic.

## Updating this record

For each new evidence item record exact candidate SHA, exact command or capture procedure, date/time, result and a retained report or artifact SHA-256. Keep a test pass, build, migration fixture, runtime acceptance, artifact provenance and screenshot separately identified. Mark unavailable evidence unknown/not run, never infer success from related source or an earlier screenshot.

This is an evidence index, not an executable checker. No checker is introduced because no consumer or existing integration seam has been demonstrated.
