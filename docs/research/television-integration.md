# Television-inspired agent-controlled interfaces for dim0

Research report — 2026-11-27 | Status: research complete, implementation proposed

## 1. Decision

Build on the existing dim0 applet runtime and private MCP canvas/state tools. Do not fork Television's entire server, artifact filesystem, Electron shell, authentication, or resource database. Television's useful ideas are its artifact authoring workflows, focused presentation, reusable UI recipes, and reactive resource semantics. Jazz remains the authoritative persistent store; the existing dim0 board, account, grant and recovery boundaries remain intact.

Start with a standalone bug-fix PR for event handlers inside mapped lists. Follow it with shared author-time validation for browser and MCP writers, then an ergonomic applet authoring skill and typed artifact operations. Only later consider shared resource projections or arbitrary HTML. The latter is not required for the first useful agent-generated application.

### Evidence and scope

- dim0: https://github.com/drunkod/dim0/tree/7376abcd2f0428a60295b61e529398a0c5924e01 (main, PR #39 merge).
- Television: https://github.com/telepath-computer/television/tree/174e52ef75dda6a94b3fef454b827245a0c0f20e (1.5.10).
- Source clone: docs/television; separate shallow Git checkout excluded locally from dim0. Both repositories indexed separately with CodeGraph 1.6.2. The dim0 shallow clone borrows objects from the existing dim0-jazz-port checkout; do not remove that dependency without first making the clone self-contained.
- dim0 graph: 1,579 files, 24,339 nodes, 60,420 edges. Television: 952 files, 19,599 nodes, 63,479 edges. Counts recorded before adding research fixtures.
- DeepWiki: https://deepwiki.com/telepath-computer/television. The supplied Q&A identifies CLI/REST/ACP rather than native MCP; direct web retrieval did not return usable content. Local Git source is the primary evidence for this report.
- Television root LICENSE is MIT; preserve notices for any reused source and check file-specific/third-party assets. The Television name/logo are not licensed by that notice.
- No dependencies installed or application services started for Television; local Node 26 differs from Television's documented Node 24 requirement. Television runtime behavior has not been independently rehearsed.

## 2. Source crosswalk

| Television source / symbol | Responsibility | dim0 equivalent / destination | Decision |
|---|---|---|---|
| packages/artifact/src/model.ts; PathArtifact, UrlArtifact | Registry entry, path or URL reference | integrations/patchboard/apps/server/src/canvas-entity-service.ts; canvas note with style.type=applet and content.markdown | Keep Jazz entity and UUID; no second artifact registry |
| packages/shared/src/client.ts; ChannelClient, ArtifactClient, TelevisionClient | Typed REST operations for channels/artifacts | integrations/patchboard/apps/server/src/private-mcp.ts and browser canvas service | Keep current MCP; add typed convenience contracts only where necessary |
| packages/server/src/server-store.ts:437 createArtifact; :597 createChannel; :881 moveArtifact | Registration and channel placement | Canvas geometry and board membership; existing canvas entity transactions | Adapt lifecycle; do not port file-backed store or two-step move semantics |
| packages/web/src/views/artifact-document-host.ts:104 ArtifactDocumentHost | Select and display an artifact | webui/src/features/board/harness/node-types/applet/view.tsx; chrome/node-surface-host/applet-panel.tsx | Reuse inline and inspector views; add focused workspace view as projection |
| packages/server/src/artifact-proxy.ts:441 serveArtifactProxy; sandbox-header.ts | File/URL presentation, bridge injection, sandbox | webui/src/features/board/components/flow/widget-iframe.tsx | Reference only for separately approved HTML experiment; declarative applets first |
| packages/artifact/src/browser/artifact-bridge.ts | Host/document messages, navigation and refresh | Existing applet renderer; optional future iframe bridge | Keep bounded interpreter; do not expose privileged generic bridge |
| packages/shared/src/resources/sdk.ts; sdk-json-store.ts:598 runTransaction | Reactive resource reads/writes, optimistic changes, transactions | integrations/patchboard/apps/server/src/applet-state-service.ts; webui/src/features/applet/render/jazz-applet-state-client.ts | Reuse CAS state service; adapt bounded operations and subscription semantics |
| packages/server/src/resources/json-store.ts:70 JsonStoreType; layer.ts:302 ResourceLayer; storage.ts:95 rewriteFile | Durable JSON resource state, subscribe, access layers | Jazz appletStates and typed catalog | No additional filesystem or JSON database |
| packages/skills/skills/tv-{tasks,table,calendar,sidebar-view}/SKILL.md and artifact-workflow.md | Agent authoring recipes and composition | plugins/dim0/skills/dim0-board/SKILL.md; webui/src/features/agent/prompts/skills/applet.md | Adapt as dim0-specific examples and a versioned authoring workflow |
| packages/canonical | UI component/design vocabulary | webui/src/features/applet/registry.ts and existing design components | Map to existing tags and tokens; only copy audited MIT-compatible code if useful |

### Television lifecycle

The CLI and client create an artifact registration around an existing file/directory or external URL, then place the artifact in a channel. File-backed rendering goes through a server proxy that resolves real paths and injects host/document appearance and navigation support. Browser frames use sandbox policies; desktop partitions use a different trust model. Mutable JSON resources are a separate layer with read/write access, subscriptions, compare-and-set, optimistic operations and a bounded retry loop. Cross-artifact store binding is feature-gated. A resource route can treat the artifact ID as its access capability. These are implementation facts at the pinned revision, not a recommendation to reuse that authorization model.

### dim0 lifecycle today

Authenticated MCP call -> private-mcp.ts:66 executePrivateMcp -> scoped canvas/state service -> Jazz transaction -> browser canvas snapshot SSE / applet state poll -> AppletRenderer.

Canvas note creation uses create_canvas_entity, not the legacy create_note path. Canonical applet source is a string at payload.content.markdown; payload.style.type is applet. Use graphUid for board scope, payload.id for UUID, label.markdown for title, properties.nodePosition.position and properties.nodeSize.size for geometry. The server assigns version 1 and rejects duplicate IDs. update_canvas_entity takes the expected version and the complete replacement payload. patch_canvas_entity currently patches label_markdown only, not applet source or geometry. Deleting a canvas entity also deletes its applet state atomically.

Shared state: applet-state-service.ts:29 enforces an object/16 KiB cap; :46 reads state; :61 performs a serializable CAS write. A newly created applet can return version 0/value null until its first persisted write. State has an independent revision from the entity. The current native UI reads and writes /patchboard-private/api/applet-state; use-applet-initial-state.ts:295 polls visible applets at 1500 ms and handles stale/ambiguous replies. Do not replace retry and revision logic with optimistic last-writer-wins.

Browser agent authoring calls validateApplet in webui/src/features/agent/engine/tools.ts:232 before saving. Compiler entry webui/src/features/applet/compile/index.ts:20/43 parses and smoke-tests the initial render; the smoke test does not execute event handlers or every conditional/list branch. The current general private MCP create/update path validates outer canvas JSON but does not invoke that same applet compiler. That is a quality and consistency gap, not evidence that the declarative renderer runs arbitrary JS.

## 3. Discovered regression and isolated fix

CodeGraph and direct source inspection traced renderList -> renderNode -> renderElement -> TreeView.runAction in webui/src/features/applet/render/renderer.tsx. At lines 183–191, childEnv contains the list item and index; at line 171 the event handler forwards only action and event; at lines 118–127 runAction reconstructs state/data/derived and sanitized event without the lexical environment. The compiler accepts row references, but mapped checkbox/button handlers can fail with undefined-reference errors at runtime.

Evidence: 248 baseline tests passed. Four new example validations passed; original tasks/master-detail/agenda interaction tests failed (4/7 pass). Two dedicated nested-scope/state regression tests failed on untouched main. A research-only workaround used native control values and sanitized $event.value / $event.checked, passing 7/7 example tests.

The candidate patch in television-examples/regressions/list-action-scope-candidate.patch passes only lexical row bindings to the action runner, overlays them on latest state/data/derived, then applies the sanitized event. Inner aliases shadow outer aliases, and sibling bindings do not leak. It does not snapshot the entire state at render time. In a disposable git-archive checkout, the patched runtime passed all 257 targeted tests (16 files): 248 baseline + 7 original examples + 2 lexical regressions. Original failure logs and passing logs are preserved. No production source changed.

Independent TypeScript verification: `tsc -p tsconfig.app.json --noEmit` passed for both unmodified baseline and candidate with the two added research test files, in a disposable archive checkout. See regressions/typecheck-summary.txt (both exit codes 0).

Before merging: put tests and fix on an isolated branch; reverify types, lint, existing red-team suite, event sanitizer, nested list/shadowing behavior, stale row deletion/reorder semantics, multiple batched actions, and real browser clicks. Do not expand the grammar or permit arbitrary JS to solve this bug.

## 4. Recommended target architecture

External MCP client -> existing OAuth/board grant + verified actor -> typed applet command adapter -> shared pure validator -> current Jazz transaction/receipt/audit boundary -> existing canvas entities + appletStates -> existing applet renderer / focused presentation view.

Keep three independent domains: (1) entity/source/layout revision, (2) mutable applet state revision, (3) typed catalog dataset/record versions. Presentation mode reads the same entities rather than copying source or data into another collection. Agent focus is a user-specific intent or link, not an unconditional shared camera change. A separate opt-in follow-presenter session is a later UX feature.

### Shared compiler boundary

Extract the browser-safe, pure compilation and bounded interpretation portions into a workspace package consumed by the server and webui. Inspect dependency boundaries before moving files: compile/, interpreter/, tree.ts, registry.ts, chart/types.ts and cn/utility dependencies. Avoid React, DOM, app-wide aliases, browser globals or eval in the shared validator. Reuse compile and smoke-test results instead of maintaining two DSLs. Preserve runtime validation as defense in depth; cap byte length, AST depth and evaluation work.

Start with applet creation and source replacement only. Apply validation at every authorized write path that can change applet source (MCP, browser, imports where supported), while preserving legacy note/document behavior. Return structured error code, message, line and column when available. Validate layout separately (finite coordinates, positive bounded dimensions, no cross-board references). Do not require rewriting all existing entities during migration.

### Proposed MCP surface — not implemented yet

| Tool or typed operation | Inputs (schematic) | Semantics |
|---|---|---|
| validate_applet | source, language/version | Pure bounded compile + initial render validation; no write, no credentials in result |
| applet.create.v1 | board_id, request_id, title, source, layout | Validate and create one entity, return entity_id and version; same request ID/same payload replays result |
| applet.update_source.v1 | board_id, entity_id, expected_version, request_id, source | Validate before CAS; preserve unrelated fields and state; define explicit state migration if needed |
| applet.patch_layout.v1 | board_id, entity_id, expected_version, request_id, layout | Typed whitelist; do not overwrite source or state |
| Existing get_applet_state / update_applet_state | Read: board_id, note_id; write: board_id, note_id, expected_version, value | Retain current tool contract; state remains independently versioned |
| applet.patch_state.v1 (later) | board_id, entity_id, expected_state_version, request_id, operations | Bounded set/remove/add operations only; atomically apply and record receipt; no arbitrary script or cross-board paths |
| applet.open intent (later) | board_id, entity_id | Return verified board/app route or request focus with user's consent; no forced navigation |

Use actual installed MCP tool schemas via tools/list, not these schematic names. Existing tools stay compatible. For typed writes, follow private-mcp.ts:85 beforeWriteSubmit, :115 withWriteLease and the :347 patch_canvas_entity receipt pattern. Bind canonical request identity to operation, actor, board, entity and payload; replay an identical authorized request, reject changed-payload reuse, check expected revision in the Jazz transaction, atomically persist receipt/event, and re-check live grant/membership before dispatch and commit. Preserve revocation, lease drain, shutdown, retry and recovery behavior. Do not silently widen existing OAuth grants. New privileges require explicit scope/consent decisions.

### Data/resource integration

Use appletStates for small app-local mutable JSON. For substantial business tables, use existing Jazz typed catalog data and authorized, paginated filtered views. private-mcp.ts:164 read_typed_view and :380 patch_typed_record are QA-gated; dataset.create.v1 via call-api-write at :209 requires table:create consent plus board-write/owner checks and feature gates. Do not treat those operations as broadly available or bypass their scope. No generic SQL or arbitrary database path.

Later: a declarative, read-only bound dataset/view handle returns a size-limited projection; applet actions may request explicit validated typed mutations where grants permit. Start with one task-list state subscription. Reuse existing authenticated SSE conventions (private-canvas-stream.ts, webui/src/features/board/jazz/jazz-canvas-api.ts), preserve monotonic revisions, snapshots on reconnect, authorization rechecks, and stream cleanup; no public capability URLs containing board/entity IDs. Compare polling and SSE under real concurrent clients before replacing the existing mechanism.

### Security boundary

Television uses artifact-path capability IDs and sandboxed browser documents; dim0 exposes board/entity identifiers to authorized collaborators and must never treat an ID as authorization. Preserve verified account, board membership, live grant, request validation, per-operation permission and receipt/audit controls. Viewer must not write. Revoked grants cannot continue writes or resource subscriptions. Guest demo never authorizes private state.

Do not port generic host-file paths or URL proxies into the private MCP surface. Arbitrary JS is not a requirement for interactive applets. If a separate HTML-artifact experiment is later approved, require reviewed CSP, opaque/sandbox origin without allow-same-origin for untrusted scripts, restrictive network/asset policy, frame-specific revocable capabilities, checked sender (event.source or dedicated MessageChannel), bounded message schema, no ambient credentials or host filesystem, and tests for exfiltration, SSRF, traversal, origin spoofing and privilege escalation. Television's exact sandbox and desktop partition allowances are not dim0's security policy.

## 5. Implementation order and acceptance

| PR / stage | Deliverable | Gate |
|---|---|---|
| A — runtime regression | Minimal lexical-scope patch + nested/shadowing + list interaction tests | Targeted suite, typecheck/lint, security tests, real clicks |
| B — shared validation | Browser/MCP parity, source validation on create/replace | Invalid source rejected without persistence; valid source roundtrips; non-applet unchanged; bounds tests |
| C — agent workflow | Expand dim0 board skill with applet grammar, examples, stable retry and state workflow | External MCP client creates a real applet on disposable board, interacts and reads back |
| D — typed applet commands | Source/layout operations, structured errors, request receipt and audit | Identical replay, altered payload conflict, stale version, revoked scope, unknown outcome recovery and no duplicate writes |
| E — presentation and data | Focused view over existing entities, read-only resource binding, optional state SSE | Two browsers, independent layout/selection, responsive design, reconnect/catch-up, scope revocation, no second database |
| F — optional HTML research | Threat model and isolated local prototype only | Separate authorization; security/ops review before any release |

Acceptance sequence on a disposable board: owner authorizes MCP, lists board, creates validated applet, verifies entity/source/version, opens UI, clicks checkbox, observes canonical state in second independently authorized browser, reloads both, updates state by MCP, verifies conflict rejection and view-only denial, revokes grant while testing in-flight requests, rehearses restart/recovery and audit. Preserve public release gates from PR #39. No production deployment or independent ChatGPT account proof is part of this research.

## 6. Research deliverables

- television-codegraph-evidence.txt: graph status and selected source/call-path evidence.
- television-applet-test-evidence.txt: baseline test output (includes initial runner-config failure followed by corrected passing invocation).
- television-examples/: runnable JSX DSL templates for tasks, dashboard, agenda, master-detail; fixture-only test harness; passing results.
- television-examples/regressions/: original failing fixtures, focused tests, candidate diff and before/after logs. Candidate tested only on disposable git-archive source.
- television-mcp-workflow.md: practical operator/agent recipe and test reproduction.

## 7. Limitations / handoff

Research and fixtures are uncommitted in docs/research. The Television clone and graph indexes are local-only. Source was examined at the pinned revisions. No Television runtime/build, authenticated MCP roundtrip, real browser visual QA, full dim0 CI or public release rehearsal was performed. Tests used existing matching-lockfile dependencies with a temporary Vitest config path adaptation; no dependency changes were made to production. Treat the candidate as reviewable, not merged or production-ready. No PR or GitHub issue was created without explicit instruction.
