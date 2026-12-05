# Wave 95 — native startup, web-result readback and body/position recovery

Base: `147784ed94a4f3375900e173bfe4d2bc8dd9f8a7` (PR #220). Wave94 qualified 77/77 hosted checks and merged at `00ae87af2170dd6cc905b4de008468632a7fd4f4`. Its source tree was verified identical to the qualified head. Wave95 is separate on feat/wave95-startup.

## Executor contracts

Ten planned gpt-6-luna low-reasoning workspace-write typewriters, one additional root-cause production correction and one fixture correction completed. The architect authored exact bytes, pinned each manifest, verified model/reasoning/sandbox, exit, output inventory, permissions and SHA-256, integrated and ran all builds/tests. 12 successful packets, 18 unique final files (the second web proof packet supersedes worker 06). All handoffs with issue references are in [handoffs](handoffs/); see [verification](verification.json). Worker 10 used the no-provider fallback, also carrying centrally authored regression/browser wiring. No executor performed design or independently changed the checkout.

## #115 — native startup

The five diagnostic packets separate resource/JS entry, React/router/local-store readiness, SQLite invocation and Rust handler, per-condition window observation, and guarded board restart. Only disposable ARM64 archives received the three diagnostic patches; these are not shipped runtime instrumentation. Fresh identity, no existing profile access or permissions changes. The first direct build-script launch was nonexecutable; explicit bash invocation of the existing script succeeded, and the locked debug ARM64 bundle was built and ad-hoc signed.

Before the fix, Rust opened SQLite and WebView loaded tauri://localhost, then Better Auth rejected the origin during eager module initialization, before main-imports-ready. The database had zero tables. The architect isolated the cause in jazz-auth-client.ts and specified lazy client construction and explicit HTTP(S)-origin validation. Existing same-origin HTTP(S) auth stays available; unsupported custom-protocol account operations report unavailability rather than inventing a session or making an unsupported request. Three origin regression cases passed.

A second disposable archive build of the same Wave94 base plus diagnostic patches and the exact production auth correction (not the other Wave95 changes) reached main-imports-ready, React render, dashboard mount, SQLite open/bridge import/first invoke, successful Rust handler and local-engine/dashboard-local-ready. The new SQLite database contained 14 tables and no boards. Both native processes cleaned up. Both full native probe exits were 1 because remote foreground activation and uniquely accessible native AXWindow failed; local-board creation and restart were not attempted. The native startup exception is corrected, not full #115 acceptance; packaged signed-in connection, physical-window controls and same-board restart remain outstanding.

## #113 — body-only plus position

One subject-bound body-only Markdown draft and one position draft, in either order, with exact predecessor identity/version/receipt admission; unchanged legacy standalone body and title/resize paths, no third mixed edit or body/resize admission. 18 new tests cover both orders, IndexedDB reopen, stale/foreign attempts and conflict/replay behavior. Installed Helium body-first actual independent Editor title change causes position conflict. Review Apply submits only remaining position; title and body survive; exact retry after lost acknowledgement, same note versions 1/2/3/4, two profile restarts, Cancel preserved and journal empty.

## #119 — web-result readback

Native board assistant controlled streaming and search/fetch fixture, unconfigured service absent; declined search has zero service/canvas dispatch and absent entity for independent reader. Explicit search/fetch confirmations and user-requested write_note create one real canonical Sheet containing exact fetched text/source link. Real OAuth board:read Viewer independently reads same ID/version/writer/payload after Owner and Viewer reload. Persisted assistant thread and citation verified. No separate write confirmation was added; the existing confirmation semantics apply to web tools. Provider results scripted, not a live-provider qualification.

Combined first Helium run passed body/position and failed web setup at the Tavily option (settings used restore-time capability snapshot). Worker 12 corrected only the test fixture: handlers before navigation; read-only capability GET accepts absent or matching account header, while service POST retains strict account header; board reload when fixture availability changes; scoped discovery checks before and after. Existing denial, save, receipt and independent readback assertions retained. Isolated --wave95-web-result rerun passed, exit 0. Combined run exit 1 is preserved, not reclassified green.

## Verification and outstanding scope

285 tests passed, one pre-existing skip, 15 files including 18 new body/position and three origin tests. Earlier 126 focused tests are included, not additive. Final TypeScript and targeted ESLint exit 0. Installed Helium used existing dependencies. Both native builds succeeded; native startup markers verified separately from failing physical-window/restart probes. Full hosted Wave95 checks not yet qualified. No issue closed by this wave.

[#57/#59/#81 provider/original runtime boundary](live-provider-boundary.md): no authorized live provider in disposable environment, original signed-in runtime not established, no matched comparison credited. Remaining broader migration and native/MCP parity issues are not claimed solved.

[Sanitized acceptance results](acceptance-results.json). Raw executor specs, expected/output artifacts, diagnostics, build/test logs and browser captures remain in ~/work/wave95-e04ud96c on the MacBook; evidence hashes are recorded in the JSON.
