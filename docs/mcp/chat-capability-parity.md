# Native AI chat ↔ external MCP: capability parity roadmap

> **Historical planning record — December 1, 2026.** The status, source anchors, examples and proposed acceptance below describe the pinned 9e56d47d baseline, not current main. Native Jazz assistant restoration and the original #60 M0/M1 experiment have since been delivered in bounded scope. See the [active roadmap](../roadmap.md), [current paired inventory](current-parity-inventory.md), [conditional inventory](conditional-parity-inventory.md) and [remaining live-provider gate](live-provider-acceptance.md). Do not interpret old checkboxes as current work assignments.


**Status:** proposed strategic workstream; implementation and full audit pending. **Tracking:** [#57](https://github.com/drunkod/dim0/issues/57). **Baseline:** [`9e56d47d`](https://github.com/drunkod/dim0/commit/9e56d47dd25f2d3b53ba4311e844ad832439940f) (main, 2026-12-01). Local source tree matched that commit. CodeGraph 1.6.2: 1,584 indexed files, 24,450 nodes, 60,858 edges, complete index, zero pending references/changes. This document records a targeted source investigation and a plan for the comprehensive audit; it is not an end-to-end acceptance report.

## 1. Product north star

Every supported board-facing outcome that a user can achieve by talking to the built-in AI assistant must also be achievable by an authorized external AI client through MCP. For example, an external model should be able to understand the board, organize notes into nested folders, create a connected diagram, build and validate an interactive applet, use document evidence, invoke supported execution capabilities and read the results. It must not be reduced to guessing raw canvas payloads.

**Parity is about domain capabilities and observable outcomes, not identical prompts, model providers, tool names, transport or generated wording.** The external MCP client normally owns its model, conversation and tool-calling loop; the existing browser agent stays the embedded conversational UI. Both must reach equivalent board operations and structured results against the same authoritative Jazz state. Do not reintroduce the retiring server OpenAI-Agents runtime merely to implement MCP. A future optional prompt/run API is a separate architecture decision, not a prerequisite for direct tool parity.

The scope includes all user-visible board-related capabilities in the repository, beginning with the actual embedded-agent tools and workflows. Audit the manual UI as well for gaps that are valuable to an AI operator. Runtime availability, board/folder scope, current role, permissions, plan limits and per-tool consent are part of capability parity. Account administration, browser-local presentation state, private memory, provider credentials and local-only boards need explicit scope decisions rather than automatic remote exposure. Document intentionally unsupported, retired and client-owned operations; never silently omit them. No raw BYOK key export, arbitrary host access, security bypass, or silent grant expansion.

## 2. Source trace: from the on-site AI chat to a board operation

CodeGraph query: `codegraph explore -p "$PWD" --max-files 4 'InputBar useChatSubmit useLocalSubmitPrompt runAgent executeToolCall'`. It found the following call path (35 symbols across four files in this exploration):

```text
Chat / FloatingAssistant → InputBar / FloatingIsland
  → useChatSubmit(text, context)
     ├─ local → useLocalSubmitPrompt(boardId, syncTranscript)
     │          → resolveAgentLlm(...)
     │          → runAgent({history, tools, llm, ctx, ...})
     │          → executeToolCall(name, args, tools, ctx, gate)
     │          → tool.run(args, ctx)
     │          → BoardMutator / search / service adapter
     └─ legacy → useSubmitPrompt(...) (retirement planned)
```

| Stage | Verified implementation | Design implication |
|---|---|---|
| Board chat surfaces | [BoardView](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/components/board-view.tsx#L25-L79); [FloatingAssistant](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/components/flow/floating-assistant/floating-assistant.tsx#L24-L55) | Reuse the embedded conversational UX and the same board context. |
| Text entry | [InputBar.proceedSend](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/components/chat/input.tsx#L184-L205) and [FloatingIsland](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/components/flow/floating-assistant/floating-island.tsx#L30-L51) | Both pass a prompt and selected/surface context to the shared submit hook. |
| Dispatch | [useChatSubmit](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/hooks/use-chat-submit.ts#L24-L49) | Routes browser vs legacy; confirmed viewers cannot run the editing assistant. |
| Model resolution | [useLocalSubmitPrompt](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/local/use-local-submit-prompt.ts#L202-L239); [resolveAgentLlm](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/services/local-llm.ts#L35-L44); [agentResolveContext](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/services/context.ts#L19-L48) | Model selection, BYOK and managed service routing are already separate from board operations. The actual context sets preferManaged when signed in; inspect the resolver, not stale comments. |
| Context and tools | [tool assembly and context](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/local/use-local-submit-prompt.ts#L375-L446) | Whole-board search with fallback, document-index readiness, runtime-dependent service tools, confirmation and working-folder context. |
| Execution | [executeToolCall](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/agent-loop.ts#L115-L151); [runAgent tool call loop](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/agent-loop.ts#L240-L264) | Shared dispatch, normalized failures and structured results returned to the model. |
| Mutation port | [BoardMutator](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/board-mutator.ts#L74-L91); [StoreMutator.createNote](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/board-mutator.ts#L311-L358); [HeadlessMutator](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/board-mutator.ts#L534-L562) | Domain verbs are already separated from scene writes; extract/reuse appropriate pure logic and adapt the persistence boundary. HeadlessMutator's existing local persistence path is not a proven Jazz adapter. |
| Native storage | [Jazz projection and flush](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/jazz/use-jazz-canvas-sync.ts#L82-L157); [native REST create/update](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-board-routes.ts#L598-L627); [MCP create/update](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L313-L345) | UI projection is layer-scoped; the native REST and private MCP handlers reuse canvas entity services. Preserve canonical Jazz data, server authorization, versions and attribution. |

### Current migration blocker: chat on native Jazz boards

The tracked source explicitly sets `jazzMode` from `VITE_DIM0_JAZZ_CANVAS`, disables transcript sync in that mode, and renders FloatingAssistant and CopilotSheet only when `!jazzMode`. This is an observed source gate, not a new browser reproduction or proof that all chat paths are unavailable. The older browser-agent path uses local stores, board persistence, and whole-board search; removing the gate alone would not demonstrate correct native Jazz context or durability. First establish the supported native chat path, including provider selection, authoritative all-layer reads, writes, cross-folder operations, transcript/context policy and attribution. Preserve the existing local-agent migration north star. Do not claim that a legacy chat journey and a native Jazz MCP journey are currently interchangeable.

### Historical restoration and current build provenance (follow-up audit, 2026-12-01)

Tracked implementation task: [#59](https://github.com/drunkod/dim0/issues/59), a prerequisite of #57.

- The locally named `main` ref is `1bf00bae37bf06234271b6e16e014f2395b3d335`, 117 commits behind `origin/main` (`9e56d47d`). The pre-Jazz board view displays the original assistant by default. The native Jazz render/transcript guards were introduced by [77d6439a](https://github.com/drunkod/dim0/commit/77d6439a929ac87892578ac15e995618dacdcade).
- The historical local checkout `dim0-jazz-port` (branch `chore/account-catalog-reconcile-20261125`, head `ccd56cd8`) retains the 26 November restoration `a6e3a378436a45ec5d9d36e1e5dd908add3e1219`. That commit is not an ancestor of current origin/main. It introduced `JazzAssistantPreview`, `JazzFloatingAssistantPreview`, shared composer/frame components and an EN/RU UI fixture. The historical source explicitly labels the preview presentation-only, with disabled textarea and send/settings controls; its test asserts disabled input and no assistant writes. Recover the local Git objects explicitly; do not assume the commit is remotely reachable. Selectively reuse presentation, not the divergent branch or an unverified runtime.
- Merged [PR #38](https://github.com/drunkod/dim0/pull/38) carried selected branding/account-locale changes to the persistent profile, not the historical assistant components. Its accepted scope was catalog/branding/locale, not native AI execution. The original local source audit confirms that full Jazz assistant runtime and transcript integration remained pending.
- The currently running local web lab on port 15178 uses `dim0-native-data-row-editing/webui` at `2de37ca9`; the backend on port 18898 runs from that worktree's server directory. The clean tracked tree equals origin/main (`35b8ce861226646d9fd4929f0b01034c8f13b45b`). The served Vite BoardView module confirms Jazz mode = 1, the !jazzMode gates, and no preview component. Read-only Helium inspection of five open tabs on the synthetic root board found mounted canvas but no assistant island, composer, or chat action. This verifies missing UI on this running build, not a public deployment or an inference/runtime test.
- Current [native/legacy route split](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/routes/index.ts#L169-L236) redirects Jazz home to the native boards list, while full chat routes still use legacy verified-auth. [LocalBoardScreen](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/local/local-board-screen.tsx#L40-L85) retains the original local-only assistant. Establish native role, context, provider/service and transcript wiring rather than bypassing gates. Acceptance: default-visible assistant; real authorized prompt/response, durable board mutation and same-state MCP readback. A disabled preview is only a presentation milestone.

No application files, credentials, running processes, board content or data stores were changed by this audit. CodeGraph traces, a screenshot and DOM summary are retained on the authorized MacBook; no real model call, new build, or test suite was run.

[Sprint handoff: native assistant recovery (#59) and experimental external MCP control (#60)](./native-assistant-mcp-control-sprint.md) — proposed default-visible composer, actual native agent integration, opt-in observation mode and server-observed activity.

### Existing code example 1 — shared prompt dispatch

Actual excerpt from [InputBar](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/components/chat/input.tsx#L198-L205):

```ts
await submit(trimmed, {
  forceNewChat,
  attachedBoardId,
  preferChatRoute,
  messageContext: buildMessageContext({ enabled: enableSelectionContext }),
  autoCreateBoard,
})
```

The same embedded chat delegates to [useChatSubmit](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/hooks/use-chat-submit.ts#L42-L49):

```ts
if (local) {
  // Forward the whole options object so submit-time inputs (e.g. the
  // selected-node messageContext) can't silently vanish at the seam; the
  // local hook consumes what applies and ignores backend-only fields.
  await localSubmit(text, options)
  return
}
await backendSubmit(text, options)
```

### Existing code example 2 — tools already form a typed capability surface

Actual excerpts from [static tool composition](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/local/use-local-submit-prompt.ts#L56-L58) and [tool groups](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/tools.ts#L624-L631):

```ts
const AGENT_TOOLS = [...agentBuildTools, searchNotes, ...memoryTools, ...skillTools]
```

```ts
export const agentBuildTools: Tool[] = [writeNote, editNote, getNote, linkNotes, arrangeNotes, navigate, createFolder]
```

Four additional tool factories are conditionally registered in [runtime tool assembly](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/local/use-local-submit-prompt.ts#L403-L409): `web_search`, `code_interpreter`, `fetch`, `doc_search`. Inspect the actual runtime conditions before claiming availability. The browser's `localTools` array (create/update/list aliases) is a separate path, not the same active chat catalog.

### Existing code example 3 — board mutation interface

Actual excerpt (comments omitted) from [BoardMutator](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/board-mutator.ts#L85-L90):

```ts
createNote(spec: NoteSpec): Promise<{ id: string; created: true; placed: boolean; offScene?: boolean }>
rewriteNote(id: string, spec: NoteSpec): Promise<{ id: string; created: boolean }>
patchNote(id: string, patch: { content?: string; label?: string }): Promise<void>
createLink(spec: LinkSpec): Promise<{ id: string }>
createFolder(label: string): Promise<{ id: string }>
```

Contrast the external MCP's current low-level create contract from [create_canvas_entity](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L313-L326):

```ts
inputSchema: z.object({
  board_id: boardId, kind: z.enum(["node", "link"]), payload: canvasEntity,
}).strict(),
```

The server calls `createCanvasEntity` under a protected write lease and checks the grant. It is not equivalent to every high-level behavior of `write_note`, `link_notes` or `create_folder` merely because it can store the JSON. For instance, [writeNote](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/tools.ts#L205-L239) validates applet source and freezes new legacy mini-app creation, and [createFolder](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/tools.ts#L345-L371) enforces depth and per-layer limits. Shared server-side validation/typed operations must preserve those guarantees for MCP.

## 3. Initial capability inventory (source only, not the completed audit)

At this baseline, the browser submit path includes 15 static tool definitions (7 build, 1 search, 4 memory, 3 guidance) and 4 conditional definitions. The standard private board read/write profile registers 11 tools in source, subject to consent and access; additional typed-record QA and allowlisted dataset operation surfaces are conditional. See [read profile](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L125-L160), [legacy note operation](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L244-L287), [canvas, QA and applet state operations](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L288-L473). This is a source inventory, not a fresh tools/list receipt. Counts are not a parity percentage: names, authority, scope and outcomes differ.

| Browser chat tool | External MCP starting point | Required outcome / tracking |
|---|---|---|
| `write_note` | Partial: `create_canvas_entity`, `update_canvas_entity`; `create_note` is a distinct legacy note surface | Typed note/source authoring, supported types, validation and layout; #53, #52, #57 |
| `edit_note` | Partial: label patch or full versioned payload replace | Semantic content edits, type validation and conflict behavior; #57 |
| `get_note` | Equivalent low-level read candidate: `get_canvas_entity` | Confirm same content/metadata and cross-folder discovery; #51 |
| `link_notes` | Partial: generic link creation | Typed endpoints, layer integrity, label and geometry; #50, #52 |
| `arrange_notes` | No typed arrange operation | Reuse bounded layout behavior and rendered bounds; #52, #48, #49 |
| `navigate` | Manual layer IDs / browser URL | Explicit parent/layer in requests, scoped tree/deep links; no global viewer camera mutation; #50, #51 |
| `create_folder` | Partial: raw folder and parentId payload | First-class hierarchy validation, versioned reparenting and lifecycle; #50 |
| `search_notes` | Snapshot + client filtering, no typed search | Bounded all-layer search with snippets, parent IDs, pagination; #51 |
| `save_memory` | No matching private tool | Audit board vs personal memory scope and persistence; expose only authorized equivalents or review exclusion; #57 |
| `update_memory` | No matching private tool | Same scope and revision rules; #57 |
| `delete_memory` | No matching private tool | Same scope and explicit deletion policy; #57 |
| `recall_memory` | No matching private tool | Same scope and evidence; #57 |
| `learn_generate_diagram` | No equivalent guidance resource established | Versioned discoverable diagram guidance and validated authoring; #52, #57 |
| `learn_generate_applet` | No equivalent guidance resource established | Supported grammar, guidance and source validation; #53 |
| HTML widget guidance, creation and source replacement | Shared authoring guide, `write_note` with `note_type=widget` and native `edit_note` or MCP `patch_canvas_entity` with `widget_source` | #128. The installed Helium rehearsal in `wave144-typed-widget-parity-proof.mjs` uses scripted chat and OAuth MCP on the same board. It covers native creation, MCP and native edits, independent Viewer reload, replay, stale versions and invalid source. The historical widget rehearsal checks an older raw fixture. Mini-app state and source remain separate. |
| `web_search` (conditional) | No matching private tool | Client-owned web search may suffice; audit required board context and service policy; #57 |
| `fetch` (conditional) | No matching private tool | Client-owned fetch or separately scoped service; keep confirmation and result contract; #57 |
| `code_interpreter` (conditional) | No matching private tool | Audit service sandbox separately from persistent code-note execution (#54); scoped result transport or explicit unavailable; #57 |
| `doc_search` (conditional) | No matching private tool | Grounded search of authorized board documents with citations, indexing readiness; #57 |

Source for tool definitions: [board operations](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/tools.ts#L168-L473); [memory and arrays](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/tools.ts#L529-L631); [guidance](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/skills.ts#L33-L51); [conditional tools](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/local/use-local-submit-prompt.ts#L375-L409). Applet shared state already has distinct versioned get/update contracts; preserve rather than replace them. The full audit must also inventory board context/snapshots, transcript history, selected nodes, documents and attachments, tables/fields/records/views, supported code-note execution, artifact export/import, sharing, collaboration and account/plan restrictions. These are audit categories, not claims that each is implemented or callable today.

## 4. Proposed architecture (not implemented)

```text
Embedded chat → existing browser LLM/tool loop ─┐
                                                ├→ typed operation adapters
External LLM → authorized private MCP client ───┘         │
                                                shared capability contracts
                                                           │
                                          role/consent + validation + CAS
                                                           │
                                           canonical Jazz domain services
                                                           │
                                             versioned results / UI sync
```

Keep pure operation schemas, validation, errors, feature policy and domain semantics in reusable modules where practical. Browser adapters may still need local UI context; server adapters use authenticated request identity, explicit board/layer and the existing protected-write machinery. Do not import React hooks or browser-bound StoreMutator directly into the MCP server. Reconcile native Jazz vs local/legacy compatibility explicitly. Extend the existing catalog infrastructure where appropriate; do not introduce a second application database.

For the desired end state, an authorized external client could do the following sequence (illustrative proposed tool names and fields, **not available contracts**):

```ts
// Target design only; server-owned actor, explicit board + folder scope.
const folder = await mcp.callTool({ name: "create_folder", arguments: {
  board_id, parent_id: null, label: "Configuration", request_id: folderRequest
}})
// Resolve folder_id from validated structured result, not a guessed UUID.
const note = await mcp.callTool({ name: "write_note", arguments: {
  board_id, parent_id: folderId, note_type: "rectangle",
  label: "Source graph", content: "Metadata → routines → relations",
  request_id: noteRequest
}})
// Other typed operations: validated applet, link_notes, arrange_notes, search_notes.
```

The equivalent embedded assistant today has the vocabulary `create_folder → navigate → write_note → link_notes → arrange_notes`; use actual source schemas to design the shared typed contracts. Do not make an external request silently change a human viewer's current folder/camera. Return entity IDs and optional navigation/fit hints. Support explicit source/version and idempotent retry for writes, preserve collaboration attribution, and test that each side sees the other's committed result.

## 5. Whole-repository CodeGraph audit — required next milestone

1. Fetch the actual merge candidate; record commit/tree, architecture/runtime flags, CodeGraph version and index status. Work in a separate clean worktree; never replace the user's dirty checkout. Index the source if needed; record exclusions and unresolved references.
2. Trace the chat composer, floating assistant, home/chat entry and selected-context paths to tool registration, `defineTool`, actual `run` handlers, adapters, native/legacy storage and tests. Inspect model/service resolvers and their availability conditions. Distinguish declared, reachable and proven runtime paths.
3. Enumerate every user-visible board action in UI, backend/native routes and feature catalogs. Trace each candidate to its authoritative implementation and read exact source. Include manual-only operations not offered by the chat; do not treat every helper or browser action as an MCP method.
4. Obtain live MCP `tools/list` under each intended OAuth grant/role/profile (including read-only and optional QA/feature profiles). Cross-check installed plugin discovery, schemas, read/write hints, admission, canonical mutation path and result/error contract. Never assume a source registration is exposed to every account.
5. Record one stable capability ID per logical outcome: category, user journey, source SHA/path/symbol/lines, UI/agent reachability, internal tool/schema, external tool/schema or composition, scope/runtime/feature prerequisites, status, known limitation, issue, owner, test and observed revision. Use a single machine-readable inventory plus generated human-readable view; extend existing capability catalogs where compatible.
6. Classify each row as direct, equivalent composition, partial, missing, conditional/unavailable, client-owned, retired or intentional exclusion. No unknown rows silently omitted. Separate source evidence from real SDK/browser acceptance. Identify exactly what must be implemented and avoid blindly porting deprecated code.
7. Search existing GitHub issues/PRs; for each reproducible defect or source-confirmed capability gap create/update a focused English issue, including exact revision, CodeGraph trace, expected outcome, current workaround, acceptance criteria and limitations. Link #57. Never file intentional authority limits as bugs. Prioritize a small next vertical slice.
8. Use the existing authorized isolated test board to verify equivalent operations through the embedded chat and MCP SDK/installed client, with readback, browser observations, actor/version and reload. Record missing runtime support honestly. After a developer fix, retest the actual commit and update the registry; do not mark complete solely from source or a merged PR.

Suggested reproducible discovery commands (already used in this targeted source audit; run the full inventory in its own workstream):

```sh
git rev-parse HEAD
codegraph status --json "$PWD"
codegraph explore -p "$PWD" --max-files 4 'InputBar useChatSubmit useLocalSubmitPrompt runAgent executeToolCall'
codegraph explore -p "$PWD" --max-files 4 'writeNote createFolder arrangeNotes navigate searchNotes BoardMutator'
codegraph explore -p "$PWD" --max-files 3 'createCanvasEntity updateCanvasEntity requirePrivateBoardAccess privateMcp'
```

Use `git show <pinned-sha>:<path>` to verify source anchors; CodeGraph links are navigation evidence, not proof of runtime execution. For dynamic dispatch or flags, corroborate with the call site and tests. The full audit must classify every discovered relevant capability, with explicit limitations and a reproducible manifest.

## 6. Milestones and acceptance

| Milestone | Outcome | Tracking |
|---|---|---|
| P0 inventory and native chat seam | Complete CodeGraph catalog, actual native Jazz chat path, role/context/persistence mapping; no unexplained exclusions | #57 |
| P0 board authoring/discovery | Folders, reparenting, typed lookup, layout/group operations, validated applet authoring, correct persisted state | #50–53 |
| P1 runtime and knowledge | Document evidence, service results, supported code execution, context/history and review decisions; no host/key leaks | #54, #57 |
| P1 end-to-end parity | Embedded chat and installed MCP client achieve the same supported board outcomes; browser view, reload, attribution, conflicts, denial/retry | #57; #48/#49/#55 as relevant UX/runtime blockers |
| Continuous drift prevention | Every new or changed embedded board capability updates the shared inventory, corresponding external contract or approved exception, and paired acceptance coverage | #57 |

**Definition of done:** full inventory with no unclassified rows; all in-scope supported board capabilities accepted through both entry points or explicitly reviewed exclusion with reason and replacement path. Use deterministic fixtures and compare board/entity/link/state outcomes, evidence, versions and role behavior, not generated prose. Exercise root/nested boards, cross-folder search, notes and diagrams, validated interactive applet state, data/table operations, execution where available, persistence/reload, simultaneous editors, stale writes and retry. Record unavailable features rather than giving them a passing mock status. Verify supported permissions without exposing credentials. For the 1C prototype acceptance scenario, a client must create an architecture with six folders, author linked components, inspect and update their state, and retrieve results via supported MCP tools; the embedded chat must reach equivalent domain outcomes. Previous issues [#48](https://github.com/drunkod/dim0/issues/48), [#49](https://github.com/drunkod/dim0/issues/49), [#50](https://github.com/drunkod/dim0/issues/50), [#51](https://github.com/drunkod/dim0/issues/51), [#52](https://github.com/drunkod/dim0/issues/52), [#53](https://github.com/drunkod/dim0/issues/53), [#54](https://github.com/drunkod/dim0/issues/54), [#55](https://github.com/drunkod/dim0/issues/55) are the initial backlog, not the complete inventory.

Existing test anchors include `webui/src/features/agent/components/chat/input.test.tsx`, `engine/agent-loop.test.ts`, `engine/tools.test.ts`, `engine/board-mutator.test.ts`, `engine/tool-schema.test.ts`, and `integrations/patchboard/apps/server/test/canvas-entity.test.mjs` (paths under the agent directory where indicated). These were identified by CodeGraph; no suites were run for this documentation change. No new runtime tests, provider calls, dependency installation or code implementation are claimed here.

## #54 — saved Code Sandbox source is not an execution

An authorized writer can persist source in either catalog with `create_code_sandbox`. The
`receiptId`, `entities` and `replayed` fields identify the original save, not a run.
Use an authorized `get_canvas_entity` read to see the current source and version;
a replayed save receipt does not prove that the note still exists or has not changed.
There is no Jazz saved-revision run or result lookup. Do not treat interpreter output,
an applet's shared state, or an analyzer report as output of a saved code note.
A consumer must not display a successful run or fabricated stdout for a save.

## #268 — opt-in analyzer result reads over External MCP

Only the private synthetic prototype board configured for #268 exposes the read-only tools below. They use the existing OAuth consent-bound board grant with board:read and current Jazz membership. They do not enable analyzer execution, grant write access, or create public artifact URLs. The ordinary Code Interpreter remains unchanged; #269 production admission and MCP launch/consent are unresolved.

| Tool | Input | Result |
| --- | --- | --- |
| get_portable_analyzer_run | board_id, run_id (UUIDs) | Existing completed run, provenance, report IDs/names/MIME/byte lengths/SHA-256 (same IDs as native chat) |
| read_portable_analyzer_report_chunk | board_id, run_id, artifact_id (UUIDs), offset, length (1–16384 bytes) | Base64 original bytes, offset, chunk size/digest, full report length/digest, next_offset or null |

Example: get the run by the stable run_id returned in the native chat. For each of its reports call the chunk tool with the same board_id/run_id and report.id as artifact_id, offset=0, length=16384; decode each data field and follow next_offset until null. Verify contiguous offsets, chunk_sha256, total byte length and full SHA-256 before saving to the allowlisted filename. Treat HTML as an attachment, not executable markup. Each call repeats grant admission, board membership, scope and canonical integrity validation. The service currently reconstructs the bounded (max 16 MiB) report for integrity verification per read; this is a correctness-first prototype, not a bulk streaming API.

No provider, Mac runner, working directory, new business storage, or new scope participates in reads. Disabled by default; local proof and main acceptance must be recorded separately. Read parity is not full launch parity.
