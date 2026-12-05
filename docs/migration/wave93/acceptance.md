# Wave 93 — mixed Apply, two-child adoption and full-page board chat

Issues: [#113](https://github.com/drunkod/dim0/issues/113), [#112](https://github.com/drunkod/dim0/issues/112), [#81](https://github.com/drunkod/dim0/issues/81). Delivery: [PR #219](https://github.com/drunkod/dim0/pull/219). References: [Wave 92 acceptance](../wave92/acceptance.md), [Wave 91 adoption](../wave91/acceptance.md).

## Delivery provenance
- Main at 18fadff17b55796a1e0dfd17c837162170fccdd8.
- Dependency-ordered merge previews: #216 at 97cc3c6b3d1d9672b4dc8af8ad180c35d43a6fc6, #217 at e7326d46ef260717c384f8957f5775c5f9e8e614, #218 at af9c72837fc18abc67b3f75dc663c66aa23f55e3, then Wave 92 at ec7cb874756a7ef9befc4d938ab7bd1532e80dfc.
- Result 58c08f4737ad243f0ecd46ed5e178efed6d2b167 has the identical tree da699ddce298abc3ce1b7deadb092ac71cef5618 as Wave 92. No force-push or merge of main. Original Wave 92 worktree retained.
- Existing PR #219 initial hosted checks: 74 successful Actions checks, two failures, successful Devin Review context. The frontend job failed on an outdated local two-move assertion and missing Russian observation selector labels; both corrected and tested here. Topic mutation browser job failed at the revised description visibility assertion, but passed locally without code or assertion changes. The new head requires independent hosted qualification.

## Architect/executor boundary
Ten original gpt-6-luna low-reasoning workspace-write executions produced 18 exact files. Architect prepared all implementation bytes, references, specifications and expected hashes; executors copied only. One lint correction and one combined localization/browser-proof correction accepted; an empty-output correction was rejected (exit zero was not sufficient). Final inventory: 20 unique source/test files. See handoffs and verification.json. Tests, builds, review, Git and publication performed centrally.

## Contracts and qualification
- #113: explicit Apply only for a known uncommitted mixed stale conflict; exact reviewed suffix consumed once, fresh request IDs with provenance, same operation order and field patches. Unknown outcomes remain reviewable but cannot be reapplied. Focused memory and IndexedDB cover both orders, first commit, concurrent reviews and lost acknowledgements. Actual Helium journey: v1 -> v2 -> independent competing edit v3 -> replacement v4, exact retry after lost acknowledgement/restart, unchanged competing body, empty journal.
- #112: the existing local planner already admitted the shared validator's two-child contract, so no additional production planner change was needed. Unit coverage exercises two moves, stale and frozen plans, third-child denial. Actual local UI promotion with independent Viewer and MCP: one tail, versions [2,1,2,1], exact replay.
- #81: board-scoped full-page route uses the existing board assistant and existing thread; account/board/route fences and guarded selection; preserve canvas behind an inert wrapper. Drawer action preserves selected thread, reload, follow-up, and Back to board. No opening writes or extra threads; wrong-board URL denied. Scripted provider only, original signed-in runtime not matched. Initial proof read during streaming before the final journaled merge; corrected to wait for completed composer and authoritative persisted message, with exactly-one user/assistant assertions.

## Commands and results
- Frontend focused suites: 315 passed in 24 files, one pre-existing skip. Observation and i18n regression: 7/7 in two files. Final targeted ESLint and TypeScript exit 0.
- From integrations/patchboard: pnpm --filter @patchboard/web exec node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --wave93-closeout --helium. Mixed Apply and two-child journeys passed. Full chat initially failed a premature persisted-message assertion. Corrected isolated --wave93-full-chat journey exited 0.
- From same directory: pnpm --filter @patchboard/web exec node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --wave63-topic-mutation --helium. Exit 0, unmodified assertions.
- Browser rehearsal reused installed dependencies. Initial pnpm task-state symlink was replaced by a private real directory. pnpm's pre-script install subsequently warned about the linked hoist directory, but all four reported successful journeys actually ran on the locally built source using existing dependencies. This is not a clean dependency install or complete CI result. Full hosted suite remains a gate.
- No issue closures. No authorized live-provider proof (#57/#59). New local acceptance is scoped to these journeys, not complete migration parity.

Sanitized proof summary: acceptance-results.json. Detailed original local executor logs and browser evidence: ~/work/wave93-rptt1a5r on the MacBook.
