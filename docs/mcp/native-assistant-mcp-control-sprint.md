# Native assistant recovery and experimental external MCP control

> **Historical planning record — December 1, 2026.** The status, source anchors, examples and proposed acceptance below describe the pinned 9e56d47d baseline, not current main. Native Jazz assistant restoration and the original #60 M0/M1 experiment have since been delivered in bounded scope. See the [active roadmap](../roadmap.md), [current paired inventory](current-parity-inventory.md), [conditional inventory](conditional-parity-inventory.md) and [remaining live-provider gate](live-provider-acceptance.md). Do not interpret old checkboxes as current work assignments.


**Status:** proposed sprint handoff, not implemented. Baseline: main 9e56d47d, 2026-12-01. Tasks: [#59](https://github.com/drunkod/dim0/issues/59) and [#60](https://github.com/drunkod/dim0/issues/60); umbrella [#57](https://github.com/drunkod/dim0/issues/57). Historical audit and source provenance: [capability parity roadmap](./chat-capability-parity.md).

## Sprint implementation handoff — 2026-12-01

**Goal:** default-visible, genuinely working embedded AI assistant on the current native Jazz board, with one small reproducible end-to-end read/write journey first. Preserve existing legacy/local behavior. Related: umbrella #57, experimental external-control/observation mode [#60](https://github.com/drunkod/dim0/issues/60). Do not conflate interface recovery with working native inference, or require full MCP tool parity before the first working chat slice.

### Current architecture and the missing connection

```mermaid
flowchart TD
  Home[Legacy home / chat route] --> Composer[InputBar / FloatingAssistant]
  Local[Device-local board] --> Composer
  Native[Native Jazz BoardView] -->|Jazz guard disables| Missing[No assistant mounted]
  Composer --> Submit[useChatSubmit]
  Submit -->|Browser runtime| Run[useLocalSubmitPrompt / runAgent]
  Submit -->|Legacy fallback| Old[Legacy backend agent]
  Run --> Mutator[StoreMutator / HeadlessMutator]
  Mutator --> Scene[Legacy / local canvas and persistence]
  MCP[External private MCP] --> Domain[Native canvas entity service]
  REST[Native browser REST] --> Domain
  Domain --> Jazz[(Canonical Jazz board)]
  Jazz --> Sync[Authenticated SSE / REST snapshots]
  Sync --> Native
  Run -. Missing native tool context and mutation adapter .-> REST
```

Solid paths are source-observed entry points, not proof every legacy runtime is deployed. The dotted adapter is proposed. The current native scene has its own synchronization path: local CanvasStore changes are debounced and flushed after 100 ms; remote snapshot changes are excluded. Merely invoking a legacy StoreMutator on this scene does not prove that an awaited tool result is committed or that off-scene writes target Jazz.

### Proposed target

```mermaid
flowchart LR
  Human[User prompt] --> UI[Default-visible composer / drawer]
  UI --> Context[Native board, role, layer and transcript context]
  Context --> Run[Existing browser LLM / agent loop]
  Run --> Port[Native board operation adapter]
  Port --> REST[Session-authorized native REST]
  External[External AI / MCP SDK] --> MCP[Private MCP / grant admission]
  MCP --> Domain[Shared typed board operations]
  REST --> Domain
  Domain --> Jazz[(One canonical Jazz store)]
  Jazz --> Sync[Existing snapshot sync]
  Sync --> Canvas[Both viewers see committed result]
  Domain --> Result[Structured result / ID / version]
  Result --> Run
  Result --> External
  UI --> History[Board-scoped conversation history]
```

Keep model inference and chat UX in the existing browser agent. Prefer an adapter to the already-existing session-authorized native domain services rather than routing the browser through a second OAuth client or resurrecting the legacy backend. An optional protocol-adapter experiment can follow later. No new board database, broad OAuth grant or raw key export.

### Exact code anchors for the first PRs

| Concern | Existing source | Required change |
|---|---|---|
| Presentation gate | [BoardView](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/components/board-view.tsx#L34-L98) | Replace Jazz-specific blanket hiding with explicit native availability and role states; retain presentation mode and one shared chat. |
| Floating assistant context | [FloatingAssistant](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/components/flow/floating-assistant/floating-assistant.tsx#L24-L54) | It independently derives browserAgent and syncTranscript. Thread a shared native context through island and drawer; do not let the two choose different runtimes or accidentally seed legacy transcripts. |
| Local submit and provider | [useLocalSubmitPrompt](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/local/use-local-submit-prompt.ts#L202-L240) | Native Better Auth session/role and service availability are not the legacy user-store sign-in flag. Reuse browser inference and provider resolution only when configured; first vertical slice may use existing BYOK path and deterministic CI client. |
| Board tools/context | [tool assembly / context](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/local/use-local-submit-prompt.ts#L375-L446) and [BoardMutator](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/agent/engine/board-mutator.ts#L74-L91) | Authoritative all-layer read and native mutation port, explicit working folder and committed results; audit helpers that assume StoreMutator/HeadlessMutator, local document/memory stores, scene and auto-arrange. |
| REST and MCP reuse | [browser create/patch/update/delete](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-board-routes.ts#L593-L633) and [MCP create/update/patch](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L313-L375) | Both already call native domain services. For first slice reuse native read/create and versioned label patch; retain role checks and request identity. |
| Browser data transport | [same-origin REST and SSE](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/jazz/jazz-canvas-api.ts#L37-L112) and [change flush and snapshot sync](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/jazz/use-jazz-canvas-sync.ts#L201-L274) | Use confirmed REST result then native remote projection. Avoid optimistic agent scene writes causing a second sync write; coordinate dirty human drafts and conflict handling. |
| Full chat and history | [legacy full chat vs native board auth](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/routes/index.ts#L197-L236) | Use the same board-scoped conversation for island/drawer on native auth; retain no cross-account leakage. Cross-device transcript persistence is a separate verified step if no native adapter exists. |

### Existing examples and proposed seam

Actual source: BoardView currently uses these conditions (excerpt, #59 baseline):

```tsx
const jazzMode = import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1"
const syncTranscript = browserAgent && !jazzMode
// Later:
{!jazzMode && !chatSheetOpen && !presentationMode && boardId && (
  <FloatingAssistant
    boardId={boardId}
    currentChatId={currentChatId}
    onOpenFullSheet={() => setChatSheetOpen(true)}
  />
)}
```

Proposed UI policy sketch, not a paste-ready implementation:

```tsx
// Derived from verified native session, role, model and adapter readiness.
// Pass this same state into the island, drawer and submit guard.
const showAssistant = !!boardId && !presentationMode && !chatSheetOpen
const allowSubmit = nativeAgentReady && canEdit && modelReady
// On Jazz boards, mount the existing frame regardless of allowSubmit.
// If false, show the real reason and model settings / retry when applicable.
// Never silently fall back to a legacy backend against a Jazz board.
```

Actual source: current browser native transport already has a typed create helper:

```ts
export function createJazzCanvasEntity(
  boardId: string,
  kind: JazzCanvasRecord["kind"],
  payload: JazzCanvasRecord["payload"],
): Promise<JazzCanvasRecord> {
  return jsonRequest("create", "/create", {
    method: "POST",
    data: { board_id: boardId, kind, payload },
  })
}
```

See [exact helper](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/jazz/jazz-canvas-api.ts#L90-L99). Minimal proposed native operation adapter (illustrative only; payload builder and result mapping must follow actual contracts):

```ts
// Proposed create-note adapter for one supported note type.
// Use the existing note builders/validator, not a guessed payload.
const payload = buildValidatedNotePayload(spec, boardId, workingRootId)
const committed = await createJazzCanvasEntity(boardId, 'node', payload)
// Return the actual committed ID and placement semantics expected by BoardMutator.
// Read version from committed; project via existing sync, not a second local write.
```

Implement a proper interface/context seam instead of casting a new class to StoreMutator. Whole-board reads must come from the authorized Jazz snapshot (bounded at 500 today; pagination tracked by #51), not stale local IndexedDB. In the first slice explicitly disable unsupported folder/off-scene, layout, memory, attachments, execution or remote document tools until their native semantics are wired. Include only truthful available tools in the LLM schema; retain the full original capability inventory for #57. Never show a mock completion as real model success.

### Sprint sequence

| Order | Small deliverable | Exit gate |
|---|---|---|
| S0 / recover | On a fresh worktree from origin/main, inspect the historical local commit and port the existing composer/frame/greeting selectively with current main i18n (no dependency replacement). | Native home and board show assistant by default, EN/RU + 430 px; unavailable is honest, no writes. |
| S1 / first live turn | Use existing browser agent with native role/model readiness, one board-scoped transcript and authoritative read + one text-note create/label edit through native REST. Reuse existing validation and server-side checks. | Actual prompt produces real result; same entity ID/content/version/actor visible in another browser and via scoped MCP; reload confirms persisted board state. |
| S2 / finish chat slice | Island/drawer share history; route native auth; configure BYOK or supported managed service, maintain confirmations, denial, cancel/uncertain and conflict behavior. Implement verified native context for folders/all-layer reads and additional tools incrementally. | Both surfaces continue same conversation; no hidden legacy writes or permission bypass, unavailable tools clear. |
| Parallel #60 | Manual observation mode then truthful external MCP write-status indicator; can be tested using existing MCP independently of #59. | No global locking; actual MCP activity visible, built-in history retained. |
| Next #57 | Complete inventory and parity; add each missing board capability to shared typed contracts and paired browser/MCP acceptance. | No unexplained gaps or mocked runtime claims. |

Suggested review split: first focused PR restores presentation and explicit readiness, second delivers the smallest working native chat turn and parity evidence; further capability work in small follow-ups. Do not mark #59 complete after S0 only. Preserve historical commit via the local repo: `git show a6e3a378:webui/src/features/agent/components/chat/jazz-assistant-preview.tsx`; inspect `composer-frame.tsx`, `floating-assistant-frame.ts` and the old QA fixture. The old commit is not verified remotely reachable; developers without the MacBook may reuse existing main components and these documented behaviors. Do not cherry-pick the 51-file historical localization change wholesale.

### Focused acceptance

- [ ] Start from fresh origin/main (not the 117-commit-behind local main). Record SHA/tree and runtime mode. Preserve legacy and device-local behavior; no dependency migration, production deployment, or database rebuild required by the presentation slice.
- [ ] Native owner/editor sees the real assistant by default; model settings and honest unavailable state reachable; EN/RU at desktop and 430 px. No fake LLM responses.
- [ ] Deterministic LLM fixture exercises actual browser agent tool loop through native REST. Separately, with authorized configured provider, prompt `Create a note named Sprint proof` returns real model output and persisted note. Then edit its title using the same stable request on the versioned label-patch path; check replay, stale conflict, role change, reload/restart and MCP readback.
- [ ] One conversation across island/drawer; per-board/account transcript scope, explicit history durability limits; no accidental legacy transcript fetch or hidden second tool execution. Denied/unsupported operation returns actual error; off-scene/conditional tools not advertised prematurely.
- [ ] Compare actual board state, not generated prose; do not change manual edit behavior or existing protected write-drain semantics. Link exact browser/SDK evidence to #57. #60 is independent UX telemetry, not a substitute for chat acceptance.

Priority recommendation: P0 for S0/S1; keep #59 open until working native prompt + durable operation acceptance. This handoff is a source-verified plan, not implemented application code. No provider calls/builds/tests were performed for this documentation update.

---

## Experimental external MCP control and activity visibility

**Relationship:** #59 restores the actual native assistant; #57 tracks full capability parity. This issue concerns control-mode UX and truthful external activity, not new authorization or another AI runtime. It can start in parallel with #59 on the existing MCP-enabled synthetic board. Proposed priority: P1 for the activity feature, with a small first UX slice in the current MVP sprint.

## User story and decision

As a developer watching an external AI client build a prototype through MCP, I want to see that activity on the board, avoid accidentally starting a competing embedded-agent turn, and switch back to the built-in assistant without losing my conversation.

**Recommended:** a small, explicitly selected per-board/per-tab observation mode (feature flag off by default for rollout), not an automatic global board lock. The ordinary built-in assistant remains the default. Keep the existing composer/history accessible rather than removing the entire chat. On a narrow viewport a compact status pill may replace the expanded input. Manual editing, Data, Share, Back and collaborators remain available. Presentation mode keeps its existing intentional chrome policy. Provide text and an accessible status, not gray color alone.

| State | Display | Local AI composer |
|---|---|---|
| Built-in mode / ready | Ask the board | Enabled if role and model allow |
| Built-in mode / external calls detected | External MCP activity, non-blocking | Unchanged; optionally warn about concurrent agent edits |
| External observation / idle | External MCP mode — waiting for tool calls | Disabled; history and Return to assistant available |
| External observation / active | External MCP — applying changes (count, safe operation label) | Disabled; history available |
| External observation / recent result | Last observed operation completed / failed, then idle | Disabled until explicit return |
| External observation / status unavailable | Activity unknown — reconnecting | Disabled until explicit return; never pretend the external agent stopped |

A valid connected-app grant, an authenticated HTTP stream, or a changing canvas is NOT proof an external AI is executing. HTTP MCP may be stateless between calls, and an external model may think for minutes without contacting the board. Distinguish observed calls, last committed result and explicit local viewing mode; do not infer model progress, expose hidden reasoning, advertise a remote Stop action, or revoke a grant by switching this mode. If native inference is not yet ready, the return button must show its real unavailable/setup state, not falsely enable the input.

## Current code evidence (main 9e56d47d)

- [BoardView](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/components/board-view.tsx#L62-L98) owns assistant island, drawer and confirmation mount; [native board chrome](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/harness/canvas/harness-canvas.tsx#L665-L684) already has role/presentation-aware controls. Use the existing surface and state rather than a second overlay competing for canvas space.
- [per-invocation admission and withWriteLease](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L77-L124) already tracks protected write lifetimes. [canvas create/update callbacks](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L319-L345) check grant and board match inside the lease; the server must emit activity only after relevant admission, exact board and live role checks. A lease is for safe revocation/drain, not an external LLM session.
- [versioned label patch](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/private-mcp.ts#L347-L375) has request receipts and audit evidence; do not assume all generic CRUD operations already have the same durable receipt contract. [canvasBoardRole and authorized reads](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/canvas-entity-service.ts#L93-L112) is a native membership seam.
- [canonical create/update](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/integrations/patchboard/apps/server/src/canvas-entity-service.ts#L124-L166) records the verified actor in updatedBy. Browser and MCP for the same person can have the same actor; updatedBy alone cannot distinguish the source.
- [snapshot shape](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/jazz/jazz-canvas-api.ts#L8-L21) has no origin/channel; [authenticated load and SSE](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/jazz/jazz-canvas-api.ts#L56-L87) and [SSE plus 1500 ms fallback](https://github.com/drunkod/dim0/blob/9e56d47dd25f2d3b53ba4311e844ad832439940f/webui/src/features/board/jazz/use-jazz-canvas-sync.ts#L227-L274) already synchronize board data. Reuse this native auth/refresh pattern for a small separate activity projection; do not infer source from a snapshot diff.

CodeGraph 1.6.2 trace: createCanvasEntity/updateCanvasEntity ← executePrivateMcp and privateBoardRequest; useJazzCanvasSync → loadJazzCanvas/subscribeJazzCanvas/updateJazzCanvasEntity. This source audit verifies extension points, not an existing activity feature.

## Proposed architecture

```mermaid
flowchart LR
  User[Human / board UI] --> Mode[Local mode selector]
  Mode --> Chat[Existing assistant composer / history]
  Chat -->|Built-in and ready| LLM[Existing browser agent]
  LLM --> REST[Native session-authorized board API]
  Ext[External AI / MCP client] --> OAuth[Scoped private MCP / live admission]
  OAuth --> Ops[Shared native domain operations]
  REST --> Ops
  Ops --> Jazz[(Canonical Jazz board)]
  Jazz --> Sync[Existing authenticated canvas SSE / REST]
  Sync --> Canvas[Canvas and collaborators]
  OAuth -. Authorized call lifecycle .-> Activity[Bounded board activity projection]
  Activity -. Authenticated status polling .-> Mode
  Mode -. Status only .-> Chat
```

Solid paths are the intended board-data architecture (native assistant adapter from #59 is pending). Dashed paths are proposed telemetry/UX. The activity projection is observational; it must never become a second source of board truth, an authorization decision, or a lock.

## Sprint implementation (small increments)

**M0: UI experiment, no backend changes.** Add a board-scoped, session/tab-local mode flag (suggested feature flag VITE_SASHAI_MCP_OBSERVE=1; not existing). Default built-in. Keep composer frame and history mounted; disable submission in both island and drawer, including hotkey and pending prompt paths. Prevent switching while an existing built-in turn is in flight, or require its existing supported completion/cancel path; never silently drop it. Show only 'External MCP mode — activity not monitored' until M1 is available. Reset on board/account change, preserve only this tab's per-board selection if desired; no board-wide lock or schema migration.

**M1: actual observed write activity.** Add a server-owned, bounded in-memory projection keyed by board, behind a server flag, for the current single-process local web MVP. Start a handle at an already authorized MCP write callback, AFTER scope and board matching and live membership validation, close exactly that handle in finally. Retain the protected SQL write lease/revocation checks and transactional domain role/CAS checks. Record outcome from actual tool result, not HTTP 200: successful confirmed mutation, replay/no-op, denied/conflict/failure or unknown/uncertain. For a first vertical slice wire create_canvas_entity and update_canvas_entity; later cover patch/delete/applet/catalog/typed record and report coverage explicitly. Never mark unauthorized calls or tools/list as active. Do not double-count retries or report a committed operation until its domain call returns success. A pending/unresolved write on crash must not be reported as completed.

Expose a proposed authenticated same-origin GET /patchboard-private/api/agent-activity?board_id=...; use existing Better Auth + canvasBoardRole authorization on each read and no-store. Aggregate safe tool labels, active count, state, last update/result, server epoch and bounded sequence; omit payloads, prompt, bearer, raw grant/client IDs and other private account data. A nonmember gets no data. Cap records, prune on idle/TTL; use server monotonic timing for expiration. Do not silently drop a still-running handle at TTL; surface unknown/stale if freshness cannot be established. On restart or missing telemetry, show unknown until a fresh valid observation; no fabricated durable history. Poll about every 1.5 s only on visible authorized board, with abort/cleanup, stale response guard and backoff. Reuse existing SSE conventions later if needed, not a second board-data polling mechanism.

**M2: expansion only after the MVP acceptance.** Consider SSE status events, verified client display name where policy permits, and optional explicitly declared begin/end run with scoped expiring heartbeat if clients need progress between calls. Multi-worker deployment needs a reviewed shared projection/aggregation; do not claim that in-memory telemetry works across workers. An optional embedded chat routed through a real MCP client adapter may be useful for protocol-parity rehearsals later, but do not require a self-OAuth round-trip or duplicate LLM loop to implement external observation. A real external installed MCP client is the protocol acceptance path.

## Proposed code sketches (not present in main)

```ts
type AssistantMode = 'embedded' | 'observe_external_mcp'
type ExternalActivity = {
  board_id: string; epoch: string; seq: number;
  status: 'idle' | 'active' | 'recent' | 'unknown';
  active_count: number; last_result?: 'committed' | 'replayed' | 'failed' | 'unknown';
  last_tool?: string;
}
// A UI-only predicate, never the authorization check for writes.
const allowNewTurn = mode === 'embedded' && nativeAgentReady && canEdit
// Keep history visible. Submit handlers also enforce this predicate.
```

```ts
// Sketch within an existing authorized MCP write callback.
// Existing withWriteLease and authoritative mutation checks stay in place.
// After admitted(scope), board_id === grant.boardId and live role validation:
const activity = externalActivity.begin(board_id, 'create_canvas_entity')
try {
  const entity = await createCanvasEntity(db, { boardId: board_id, actorId, kind, payload })
  activity.complete('committed') // actual domain success
  return output({ id: entity.id, board_id, version: entity.version })
} catch (error) {
  activity.complete(classifyObservedFailure(error)) // proposed, uncertain != failed commit
  return canvasFailure(error)
} finally {
  activity.close() // close exactly once; must not mask domain result
}
```

Activity instrumentation must be best-effort, non-throwing and non-authoritative; a telemetry outage must not change the result of a successful mutation. Use a central helper for future callbacks, but not a wrapper that publishes activity before board matching or role checks. Never expose a private SQL lease ID or trust a client-supplied actor/channel.

## Acceptance checklist

- [ ] Flag off: no new chrome/status route behavior; normal restored assistant unchanged. Flag on: default embedded; explicitly enter observation, history remains readable, local submit/hotkey/drawer blocked, switch back without losing text/history. No automatic global lock or OAuth change. Native unready is honestly labeled.
- [ ] Real MCP SDK/installed-client create and update on synthetic board: authorized call shows external activity and canonical result appears via existing sync; compare entity ID, version and updatedBy. Use deterministic controlled delay for active state; never rely on a very short real call being seen by one poll.
- [ ] Idle valid grant and tools/list don't show active. Denied/foreign board requests don't publish active status; unauthorized status read denied. Another browser's manual edit does not appear as MCP. Reconnect, revoked grant, stale/out-of-order response and restart do not leave a permanently active indicator.
- [ ] Two overlapping authorized callbacks: independent handles, count decrements correctly, errors/conflicts/no-op/uncertain outcomes not mislabeled as committed. A second human can edit concurrently; original CAS and disconnect-drain regression checks remain green.
- [ ] EN/RU at 430 px and desktop; compact accessible text, keyboard navigation, focus, no overlap (#48/#49), no exposed token/prompt/payload, no polling after leaving board. Record exact head, feature flags, status trace and Helium screenshots.
- [ ] Keep M0 and M1 separately reviewable, list remaining uninstrumented tools and deployment limitation. Do not close #57 or #59 based solely on this observation-mode demo.

Document scope: design and implementation proposal, not an implemented feature. No new code execution, model calls, app build, permissions or production changes in this research.
