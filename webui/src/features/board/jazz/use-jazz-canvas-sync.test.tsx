import { act } from "react"
import { Canvas, CanvasProvider } from "@canvas-harness/react"
import { CommunityPageSurface } from "../community-page/community-page-surface"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { asNodeId, computeAutoFitHeight, createCanvasStore, type CanvasStore, type OpBatch } from "@canvas-harness/core"
import { createDefaultNote } from "@/features/board/types/note"
import { noteToNode } from "../harness/convert/note-to-node"
import { applyStyleMemory } from "../harness/canvas/use-create-handlers"
import { useStyleMemory } from "../harness/canvas/use-style-memory"
import { createConfirmedPageViewTransition } from "../harness/canvas/confirmed-page-view-transition"
import { createPageTransitionEditor } from "../harness/canvas/text-editor-adapter"
import { bindConfirmedBoardProjection, readConfirmedRecordVersion } from "../view-data/confirmed-board"
import { InMemoryEngine } from "@/features/board/persist/local/in-memory-engine"
import { JazzNoteOutbox } from "./jazz-note-outbox"
import { readCommunityPageProjection } from "../community-page/projection"
import { useJazzCanvasSync } from "./use-jazz-canvas-sync"
import { isGenerationActive } from "../harness/canvas/generation-barrier"
import { JazzCanvasApiError, JazzCanvasReadNetworkError, type JazzCanvasRecord, type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { currentJazzIdentity } from "./jazz-auth-client"
import { getLocalStores, createLocalStores } from "@/features/local-stores"
import { loadJazzCanvas, patchJazzCanvasMarkdown, formatJazzCanvasEntity, updateJazzCanvasEntity, subscribeJazzCanvas, createJazzCanvasEntity, deleteJazzCanvasEntity } from "./jazz-canvas-api"


vi.mock("./jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))
vi.mock("@/features/local-stores", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/local-stores")>()
  return { ...actual, getLocalStores: vi.fn() }
})
vi.mock("./jazz-canvas-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./jazz-canvas-api")>()
  return {
    ...actual,
    loadJazzCanvas: vi.fn(),
    patchJazzCanvasMarkdown: vi.fn(),
    formatJazzCanvasEntity: vi.fn(),
    subscribeJazzCanvas: vi.fn(() => () => {}),
    createJazzCanvasEntity: vi.fn(),
    deleteJazzCanvasEntity: vi.fn(),
    updateJazzCanvasEntity: vi.fn(),
  }
})


const BOARD_ID = "board-a"
const ACCOUNT_ID = "account-a"
const NOTE_ID = "note-a"
const identity = { accountId: ACCOUNT_ID, id: "subject-a", name: "Account A" }


const record = (version = 3, markdown = "committed", withContent = true): JazzCanvasRecord => ({
  id: NOTE_ID,
  boardId: BOARD_ID,
  kind: "node",
  version,
  updatedBy: "writer-a",
  payload: {
    id: NOTE_ID,
    graphUid: BOARD_ID,
    type: "note",
    version,
    label: { markdown: "Note" },
    ...(withContent ? { content: { markdown } } : {}),
    style: { type: "rectangle" },
    properties: {
      nodePosition: { type: "position", position: { x: 0, y: 0 } },
      nodeSize: { type: "size", size: { width: 240, height: 120 } },
    },
  },
})


const snapshot = (entry = record(), role: "owner" | "member" | "viewer" = "owner"): JazzCanvasSnapshot => ({
  board_id: BOARD_ID,
  role,
  entities: [entry],
})


describe("useJazzCanvasSync", () => {
  let container: HTMLDivElement
  let root: Root
  let store: CanvasStore
  let engine: InMemoryEngine
  let callbacks: { roles: string[]; errors: string[]; ready: number }


  beforeEach(() => {
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
    store = createCanvasStore()
    engine = new InMemoryEngine()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    callbacks = { roles: [], errors: [], ready: 0 }
    vi.clearAllMocks()
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot())
    vi.mocked(subscribeJazzCanvas).mockImplementation(() => () => {})
    vi.mocked(patchJazzCanvasMarkdown).mockImplementation(async (_board, id, version, requestId, patch) => {
      if (!("content_markdown" in patch)) throw new Error("Expected content patch")
      return {
        ...record(version + 1, patch.content_markdown), id, version: version + 1,
        updatedBy: ACCOUNT_ID, requestId, previousVersion: version, replayed: false,
        receiptId: "receipt", eventId: "event",
      }
    })
  })


  afterEach(async () => {
    await act(async () => root.unmount())
    vi.useRealTimers()
    container.remove()
    engine.close()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })


  const mount = (onConnection?: (status: string) => void): void => {
    const Probe = (): null => {
      useJazzCanvasSync(store, BOARD_ID, true, null, {
        onRole: (role) => callbacks.roles.push(String(role)),
        onReady: () => { callbacks.ready += 1 },
        onError: (message) => callbacks.errors.push(message),
        onAccessRemoved: () => {},
        onConnection,
      })
      return null
    }
    act(() => root.render(<Probe />))
  }


  const waitForReady = async (): Promise<void> => {
    await vi.waitFor(() => expect(callbacks.ready).toBe(1), { timeout: 5000 })
  }


  // Keep the installed Canvas mounted at zero measured size: real EditorMount
  // and actual CanvasStore, but no renderer/pixels in jsdom. Only the REST
  // transport and account identity are the same fixture doubles as above.
  // The fake server rejects stale CAS and accepts the current version; it is
  // a spy on which expected version the real journal chooses, not native QA.
  async function mountActiveTextarea(input: string, peerBeforeAttach?: "hold-merge" | "settled") {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    })
    vi.useFakeTimers()
    let canonical = record(3, "10:00")
    let role: "owner" | "member" | "viewer" = "owner"
    const committed = () => snapshot(canonical, role)
    const outbox = new JazzNoteOutbox(engine)
    const scope = { accountId: ACCOUNT_ID, subjectId: identity.id, boardId: BOARD_ID }
    const changeBatches: OpBatch[] = []
    const unsubscribe = store.subscribe("change", batch => {
      if (batch.origin !== "remote") changeBatches.push(batch)
    })
    vi.mocked(loadJazzCanvas).mockImplementation(async () => committed())
    vi.mocked(patchJazzCanvasMarkdown).mockImplementation(async (_board, id, version, requestId, patch) => {
      if (version !== canonical.version) throw new JazzCanvasApiError(409, "patch", "Canvas version conflict")
      if (!("content_markdown" in patch)) throw new Error("Expected content patch")
      canonical = record(version + 1, patch.content_markdown)
      return { ...canonical, id, updatedBy: ACCOUNT_ID, requestId, previousVersion: version,
        replayed: false, receiptId: "receipt", eventId: "event" }
    })
    const transition = createConfirmedPageViewTransition(store)
    const mayEdit = () => ["owner", "member"].includes(callbacks.roles.at(-1) ?? "")
    const editorAdapter = createPageTransitionEditor(transition, mayEdit)
    const onRenderer = vi.fn()
    const Probe = () => {
      useJazzCanvasSync(store, BOARD_ID, true, null, {
        onRole: value => callbacks.roles.push(String(value)),
        onReady: () => { callbacks.ready++ },
        onError: message => callbacks.errors.push(message),
        onAccessRemoved: () => {},
      })
      return <Canvas store={store} tool="select" editorAdapter={editorAdapter} onRenderer={onRenderer} />
    }
    await act(async () => { root.render(<Probe/>); await vi.advanceTimersByTimeAsync(0) })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(callbacks.ready).toBe(1)
    expect(onRenderer).not.toHaveBeenCalled()
    const id = asNodeId(NOTE_ID)
    expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(3)
    expect(store.getNode(id)).toMatchObject({ content: "10:00", data: { version: 3 } })

    // Hold only the actual in-memory journal read returned to applySnapshot.
    // The subscribed refresh still loads/publishes canonical v4 normally;
    // neither the projection lease nor the real CanvasStore is substituted.
    let releasePaint: () => void = () => {}
    const paintGate = new Promise<void>(resolve => { releasePaint = resolve })
    let held = false
    let readRows: Awaited<ReturnType<JazzNoteOutbox["list"]>> | undefined
    const originalList = JazzNoteOutbox.prototype.list
    const journalSpy = peerBeforeAttach === "hold-merge"
      ? vi.spyOn(JazzNoteOutbox.prototype, "list").mockImplementation(async function (
          this: JazzNoteOutbox, requestedScope,
        ) {
          if (!held && requestedScope.accountId === scope.accountId &&
              requestedScope.subjectId === scope.subjectId && requestedScope.boardId === scope.boardId &&
              readConfirmedRecordVersion(store, NOTE_ID) === 4 &&
              store.getNode(id)?.content === "10:00") {
            held = true
            readRows = await originalList.call(this, requestedScope)
            await paintGate
            return readRows
          }
          return originalList.call(this, requestedScope)
        })
      : undefined
    let textarea!: HTMLTextAreaElement
    try {
      if (peerBeforeAttach) {
        canonical = record(4, "10:30")
        const signal = vi.mocked(subscribeJazzCanvas).mock.calls[0]?.[1]
        if (!signal) throw new Error("expected subscribed invalidation")
        await act(async () => { signal(committed()); await vi.advanceTimersByTimeAsync(0) })
        expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(4)
        expect(readCommunityPageProjection(store)?.records[0]).toMatchObject({
          id: NOTE_ID, version: 4, payload: { content: { markdown: "10:30" } },
        })
        if (peerBeforeAttach === "hold-merge") {
          expect(held).toBe(true)
          expect(readRows).toEqual([])
          expect(store.getNode(id)).toMatchObject({ content: "10:00", data: { version: 3 } })
        } else {
          expect(store.getNode(id)).toMatchObject({ content: "10:30", data: { version: 4 } })
        }
      }
      act(() => store.beginEdit(id))
      const mounted = container.querySelector("textarea")
      expect(mounted).not.toBeNull()
      if (!mounted) throw new Error("real Canvas EditorMount did not mount")
      textarea = mounted
      expect(textarea.value).toBe(peerBeforeAttach === "settled" ? "10:30" : "10:00")
      act(() => {
        textarea.value = input
        textarea.dispatchEvent(new Event("input", { bubbles: true }))
      })
      expect(changeBatches).toEqual([])
      expect(store.getInteractionState()).toMatchObject({ mode: "editing", editingTarget: { id } })
      expect(await outbox.list(scope)).toEqual([])
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
      if (peerBeforeAttach === "hold-merge") {
        expect(store.getNode(id)).toMatchObject({ content: "10:00", data: { version: 3 } })
        console.info("DELAYED_SCENE_ATTACH_EVIDENCE", JSON.stringify({
          journalReadHeld: held, journalRows: readRows?.length, canonicalVersion: canonical.version,
          scene: store.getNode(id)?.content, confirmedVersion: readConfirmedRecordVersion(store, NOTE_ID),
          initialBody: "10:00", input: textarea.value,
        }))
      }
    } finally {
      // Even if an earlier assertion fails, unblock the real pending journal
      // before restoring the spy/unmounting; no indefinitely pending refresh.
      releasePaint()
      if (journalSpy) {
        try {
          await act(async () => { await vi.advanceTimersByTimeAsync(0) })
        } finally { journalSpy.mockRestore() }
      }
    }
    if (peerBeforeAttach) {
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(4)
      expect(store.getNode(id)).toMatchObject({ content: "10:30", data: { version: 4 } })
      expect(container.querySelector("textarea")).toBe(textarea)
      expect(textarea.value).toBe(input)
      expect(changeBatches).toEqual([])
      expect(await outbox.list(scope)).toEqual([])
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    }
    const peer = async (version: number, body: string, nextRole = role) => {
      canonical = record(version, body)
      role = nextRole
      const signal = vi.mocked(subscribeJazzCanvas).mock.calls[0]?.[1]
      if (!signal) throw new Error("expected subscribed invalidation")
      await act(async () => { signal(committed()); await vi.advanceTimersByTimeAsync(0) })
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(version)
      expect(store.getNode(id)?.content).toBe(body)
      // Show the actual mounted adapter stays tied to the same editing key.
      expect(container.querySelector("textarea")).toBe(textarea)
      expect(textarea.value).toBe(input)
      expect(store.getInteractionState()).toMatchObject({ mode: "editing", editingTarget: { id } })
      expect(changeBatches).toEqual([])
      expect(await outbox.list(scope)).toEqual([])
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    }
    const escape = async () => {
      await act(async () => {
        textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        await vi.advanceTimersByTimeAsync(250)
      })
    }
    const evidence = async (scenario: string) => {
      const queued = await outbox.list(scope)
      const patchCalls = vi.mocked(patchJazzCanvasMarkdown).mock.calls
      console.info("ACTIVE_TEXTAREA_EVIDENCE", JSON.stringify({
        scenario, confirmedVersion: readConfirmedRecordVersion(store, NOTE_ID),
        scene: store.getNode(id)?.content, canonicalVersion: canonical.version,
        canonicalBody: canonical.payload.content, editorStillOpen: container.querySelector("textarea") === textarea,
        input: textarea.value, changes: changeBatches.flatMap(b => b.ops.map(op => op.type)),
        patchCalls: patchCalls.map(([, id, baseVersion, , patch]) => ({ id, baseVersion, patch })),
        genericWrites: vi.mocked(updateJazzCanvasEntity).mock.calls.length,
        queued: queued.map(row => ({ baseVersion: row.expectedVersion, patch: row.patch, state: row.state })),
      }))
      return { queued, patchCalls }
    }
    return { textarea, peer, escape, evidence, cleanup: () => {
      unsubscribe(); vi.unstubAllEnvs(); vi.unstubAllGlobals()
    } }
  }

  it("never rebinds an active uncommitted v3 textarea to a peer-confirmed v4 write", async () => {
    const active = await mountActiveTextarea("10:45")
    try {
      await active.peer(4, "10:30")
      await active.escape()
      const { queued, patchCalls } = await active.evidence("dirty-v3-peer-v4")
      // The selected fix holds the active draft before the store/outbox;
      // no attempt at all may leave the editor against either version.
      expect(patchCalls).toEqual([])
      expect(queued).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(4)
      expect(readCommunityPageProjection(store)?.records[0].payload.content).toEqual({ markdown: "10:30" })
      expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("10:30")
      expect(container.querySelector("textarea")).toBe(active.textarea)
      expect(active.textarea.value).toBe("10:45")
      expect(container.querySelector('[role="status"]')?.textContent).toContain("changed")
    } finally { active.cleanup() }
  })

  it("never dispatches a stale painted v3 editor against a canonical v4 published before its attachment", async () => {
    const active = await mountActiveTextarea("10:45", "hold-merge")
    try {
      await active.escape()
      const { queued, patchCalls } = await active.evidence("paint-v3-at-attach-canonical-v4")
      expect(patchCalls).toEqual([])
      expect(queued).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(4)
      expect(readCommunityPageProjection(store)?.records[0].payload.content).toEqual({ markdown: "10:30" })
      expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("10:30")
      expect(container.querySelector("textarea")).toBe(active.textarea)
      expect(active.textarea.value).toBe("10:45")
    } finally { active.cleanup() }
  })

  it("saves once against the matching confirmed and painted v4 after the peer snapshot settles", async () => {
    const active = await mountActiveTextarea("10:45", "settled")
    try {
      await active.escape()
      const { queued, patchCalls } = await active.evidence("paint-v4-at-attach-canonical-v4")
      expect(patchCalls).toHaveLength(1)
      expect(patchCalls[0]).toEqual([BOARD_ID, NOTE_ID, 4, expect.any(String), { content_markdown: "10:45" }])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(queued).toEqual([])
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(5)
      expect(readCommunityPageProjection(store)?.records[0].payload.content).toEqual({ markdown: "10:45" })
      expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("10:45")
    } finally { active.cleanup() }
  })

  it("saves a second same-version local edit while the first body draft is waiting for its flush", async () => {
    const active = await mountActiveTextarea("10:45")
    try {
      // The first actual editor commit updates the scene and enqueues the
      // draft before its 100ms scheduled flush. Open the next editor on that
      // local displayed value, not on a newly inferred canonical version.
      await act(async () => {
        active.textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("10:45")
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(3)
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
      act(() => store.beginEdit(asNodeId(NOTE_ID)))
      const second = container.querySelector("textarea")
      expect(second?.value).toBe("10:45")
      if (!second) throw new Error("second real editor missing")
      await act(async () => {
        second.value = "11:00"
        second.dispatchEvent(new Event("input", { bubbles: true }))
        second.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        await vi.advanceTimersByTimeAsync(250)
      })
      const { queued, patchCalls } = await active.evidence("two-local-text-drafts-before-flush")
      expect(patchCalls).toEqual([
        [BOARD_ID, NOTE_ID, 3, expect.any(String), { content_markdown: "10:45" }],
        [BOARD_ID, NOTE_ID, 4, expect.any(String), { content_markdown: "11:00" }],
      ])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(queued).toEqual([])
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(5)
      expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("11:00")
    } finally { active.cleanup() }
  })

  it("closes an unchanged active textarea after the peer update without an outbound write", async () => {
    const active = await mountActiveTextarea("10:00")
    try {
      await active.peer(4, "10:30")
      await active.escape()
      const { queued, patchCalls } = await active.evidence("untouched-v3-peer-v4")
      expect(patchCalls).toEqual([])
      expect(queued).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("10:30")
      expect(store.getInteractionState().mode).toBe("idle")
    } finally { active.cleanup() }
  })

  it("never dispatches a dirty textarea when same-version Viewer is accepted before the Board paint", async () => {
    const active = await mountActiveTextarea("10:45")
    let releasePaint: () => void = () => {}
    const gate = new Promise<void>(resolve => { releasePaint = resolve })
    let held = false
    const originalList = JazzNoteOutbox.prototype.list
    const journalSpy = vi.spyOn(JazzNoteOutbox.prototype, "list").mockImplementation(async function (
      this: JazzNoteOutbox, requestedScope,
    ) {
      if (!held && readCommunityPageProjection(store)?.nativeRole === "viewer") {
        held = true
        const rows = await originalList.call(this, requestedScope)
        await gate
        return rows
      }
      return originalList.call(this, requestedScope)
    })
    try {
      await active.peer(3, "10:00", "viewer")
      expect(held).toBe(true)
      expect(readCommunityPageProjection(store)?.nativeRole).toBe("viewer")
      // The old editable chrome is still owner until paint finishes.
      expect(callbacks.roles.at(-1)).toBe("owner")
      await active.escape()
      const { queued, patchCalls } = await active.evidence("same-version-viewer-before-paint")
      expect(patchCalls).toEqual([])
      expect(queued).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(container.querySelector("textarea")).toBe(active.textarea)
    } finally {
      releasePaint()
      try { await act(async () => { await vi.advanceTimersByTimeAsync(0) }) }
      finally { journalSpy.mockRestore(); active.cleanup() }
    }
  })

  it("never reuses a dirty textarea across a same-version replacement read lease", async () => {
    const active = await mountActiveTextarea("10:45")
    const replacement = bindConfirmedBoardProjection(store, { boardId: BOARD_ID, rootId: null }, () => true)
    try {
      replacement.bindAccountId("account-b")
      act(() => replacement.publish(snapshot(record(3, "10:00"), "owner"), "account-b"))
      expect(readCommunityPageProjection(store)?.accountId).toBe("account-b")
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(3)
      expect(callbacks.roles.at(-1)).toBe("owner")
      await active.escape()
      const { queued, patchCalls } = await active.evidence("same-version-replaced-scope")
      expect(patchCalls).toEqual([])
      expect(queued).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(container.querySelector("textarea")).toBe(active.textarea)
    } finally { replacement.close(); active.cleanup() }
  })

  it("does not revive a dirty textarea after same-version Viewer then editor role returns", async () => {
    const active = await mountActiveTextarea("10:45")
    try {
      await active.peer(3, "10:00", "viewer")
      expect(callbacks.roles.at(-1)).toBe("viewer")
      await active.peer(3, "10:00", "owner")
      expect(callbacks.roles.at(-1)).toBe("owner")
      await active.escape()
      const { queued, patchCalls } = await active.evidence("same-version-role-restored")
      expect(patchCalls).toEqual([])
      expect(queued).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(container.querySelector("textarea")).toBe(active.textarea)
    } finally { active.cleanup() }
  })

  it("uses the original confirmed version exactly once for a valid active textarea edit", async () => {
    const active = await mountActiveTextarea("10:45")
    try {
      await active.escape()
      const { queued, patchCalls } = await active.evidence("dirty-v3-no-peer")
      expect(patchCalls).toHaveLength(1)
      expect(patchCalls[0]).toEqual([BOARD_ID, NOTE_ID, 3, expect.any(String), { content_markdown: "10:45" }])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(queued).toEqual([])
      expect(readConfirmedRecordVersion(store, NOTE_ID)).toBe(4)
      expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("10:45")
    } finally { active.cleanup() }
  })

  it("does not commit an active textarea after the ordinary edit role becomes Viewer", async () => {
    const active = await mountActiveTextarea("10:45")
    try {
      await active.peer(4, "10:30", "viewer")
      expect(callbacks.roles.at(-1)).toBe("viewer")
      await active.escape()
      const { queued, patchCalls } = await active.evidence("dirty-v3-peer-v4-viewer")
      expect(patchCalls).toEqual([])
      expect(queued).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("10:30")
      expect(container.querySelector("textarea")?.value).toBe("10:45")
    } finally { active.cleanup() }
  })

  // Ordinary quick-text create, not a private Page capability. Run the exact
  // createDefaultNote -> style -> add/select/beginEdit sequence used by the
  // empty-space double-click handler with the installed React Canvas.
  async function mountPendingFirstTextCreate(input = "10:45") {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    })
    vi.useFakeTimers()
    let canonical: JazzCanvasRecord | null = null
    let role: "owner" | "member" | "viewer" = "owner"
    const committed = (): JazzCanvasSnapshot => ({
      board_id: BOARD_ID, role, entities: canonical ? [canonical] : [],
    })
    const requests: { row: JazzCanvasRecord; resolve: (row: JazzCanvasRecord) => void; reject: (reason: Error) => void }[] = []
    let settled = false
    const outbox = new JazzNoteOutbox(engine)
    const scope = { accountId: ACCOUNT_ID, subjectId: identity.id, boardId: BOARD_ID }
    const changeBatches: OpBatch[] = []
    const unsubscribe = store.subscribe("change", batch => {
      if (batch.origin !== "remote") changeBatches.push(batch)
    })
    vi.mocked(loadJazzCanvas).mockImplementation(async () => committed())
    vi.mocked(createJazzCanvasEntity).mockImplementation((boardId, kind, payload) =>
      new Promise<JazzCanvasRecord>((resolve, reject) => {
        requests.push({ row: { boardId, kind, id: String(payload.id), version: 1,
          updatedBy: ACCOUNT_ID, payload: { ...structuredClone(payload), version: 1 } }, resolve, reject })
      }))
    vi.mocked(patchJazzCanvasMarkdown).mockImplementation(async (_board, id, version, requestId, patch) => {
      if (!canonical || version !== canonical.version || id !== canonical.id)
        throw new JazzCanvasApiError(409, "patch", "Canvas version conflict")
      if (!("content_markdown" in patch)) throw new Error("Expected content patch")
      canonical = { ...canonical, updatedBy: ACCOUNT_ID, version: version + 1,
        payload: { ...canonical.payload, version: version + 1, content: { markdown: patch.content_markdown } } }
      return { ...canonical, previousVersion: version, requestId, replayed: false,
        receiptId: "receipt", eventId: "event" }
    })
    vi.mocked(updateJazzCanvasEntity).mockImplementation(async (_board, id, version, payload) => {
      if (!canonical || version !== canonical.version || id !== canonical.id)
        throw new JazzCanvasApiError(409, "update", "Canvas version conflict")
      canonical = { ...canonical, updatedBy: ACCOUNT_ID, version: version + 1,
        payload: { ...structuredClone(payload), version: version + 1 } }
      return canonical
    })
    const transition = createConfirmedPageViewTransition(store)
    const mayEdit = () => ["owner", "member"].includes(callbacks.roles.at(-1) ?? "")
    const editorAdapter = createPageTransitionEditor(transition, mayEdit)
    const onRenderer = vi.fn()
    let createAndOpen: () => string = () => { throw new Error("Canvas not mounted") }
    const Probe = ({ showBoard = true }: { showBoard?: boolean }) => {
      const memory = useStyleMemory(store)
      createAndOpen = () => {
        const note = createDefaultNote({ boardId: BOARD_ID, nodeType: "text" })
        const size = note.properties.nodeSize?.size ?? { width: 150, height: 20 }
        note.properties.nodePosition = { type: "position", position: { x: 120 - size.width / 2, y: 80 - size.height / 2 } }
        const styled = applyStyleMemory(noteToNode(note), memory)
        store.addNode(styled)
        store.setSelection([styled.id])
        store.beginEdit(styled.id)
        return String(styled.id)
      }
      useJazzCanvasSync(store, BOARD_ID, true, null, {
        onRole: value => callbacks.roles.push(String(value)),
        onReady: () => { callbacks.ready++ },
        onError: message => callbacks.errors.push(message),
        onAccessRemoved: () => {},
      })
      return showBoard ? <Canvas store={store} tool="select" editorAdapter={editorAdapter} onRenderer={onRenderer} /> : null
    }
    await act(async () => { root.render(<Probe/>); await vi.advanceTimersByTimeAsync(0) })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(callbacks.ready).toBe(1)
    expect(onRenderer).not.toHaveBeenCalled()
    expect(readCommunityPageProjection(store)?.records).toEqual([])
    expect(store.getAllNodes()).toEqual([])
    let id = ""
    act(() => { id = createAndOpen() })
    expect(id).not.toBe("")
    const nodeId = asNodeId(id)
    const textarea = container.querySelector("textarea")
    expect(textarea).not.toBeNull()
    if (!textarea) throw new Error("real Canvas EditorMount did not mount")
    expect(textarea.value).toBe("")
    expect(readConfirmedRecordVersion(store, id)).toBeNull()
    expect(store.getInteractionState()).toMatchObject({ mode: "editing", editingTarget: { id: nodeId } })
    // The creation has actually been sent but has not acknowledged when the
    // participant starts typing. Textarea input must not alter the sent body.
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(requests).toHaveLength(1)
    expect(requests[0].row).toMatchObject({ id, boardId: BOARD_ID, version: 1, kind: "node", updatedBy: ACCOUNT_ID })
    expect(requests[0].row.payload.content).toBeUndefined()
    expect(createJazzCanvasEntity).toHaveBeenCalledWith(BOARD_ID, "node", expect.objectContaining({ id }), ACCOUNT_ID)
    expect(readConfirmedRecordVersion(store, id)).toBeNull()
    const createdNode = store.getNode(nodeId)!
    // The real stock 150×20 note grows on first text: don't force an
    // artificial larger initial node or expect body-only PATCH if the
    // ordinary adapter emits content+height in the same update.
    const expectedHeight = Math.max(createdNode.h, computeAutoFitHeight({ ...createdNode, content: input }))
    act(() => {
      textarea.value = input
      textarea.dispatchEvent(new Event("input", { bubbles: true }))
    })
    expect(changeBatches.flatMap(b => b.ops.map(op => op.type))).toEqual(["node.add"])
    expect(await outbox.list(scope)).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    const verifyActive = (version: number) => {
      expect(readConfirmedRecordVersion(store, id)).toBe(version)
      expect(container.querySelector("textarea")).toBe(textarea)
      expect(textarea.value).toBe(input)
      expect(store.getInteractionState()).toMatchObject({ mode: "editing", editingTarget: { id: nodeId } })
      expect(vi.mocked(createJazzCanvasEntity)).toHaveBeenCalledTimes(1)
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
      expect(changeBatches.flatMap(b => b.ops.map(op => op.type))).toEqual(["node.add"])
    }
    const acceptOwnCreate = async (change: (row: JazzCanvasRecord) => JazzCanvasRecord = row => row, verifyInitial = true) => {
      canonical = change(structuredClone(requests[0].row))
      settled = true
      await act(async () => { requests[0].resolve(canonical!); await vi.advanceTimersByTimeAsync(0) })
      // Real flush -> normal read-after-write. No version is inferred simply
      // from node.data or the initial create request.
      if (!verifyInitial) return
      verifyActive(1)
      const row = readCommunityPageProjection(store)?.records[0]
      expect(row).toEqual(canonical)
      expect(store.getNode(nodeId)?.content ?? "").toBe("")
      expect(await outbox.list(scope)).toEqual([])
    }
    const receivePeer = async (version: number, body: string, updatedBy = "account-b") => {
      canonical = { ...requests[0].row, version, updatedBy,
        payload: { ...requests[0].row.payload, version, content: { markdown: body } } }
      const signal = vi.mocked(subscribeJazzCanvas).mock.calls[0]?.[1]
      if (!signal) throw new Error("expected subscribed invalidation")
      await act(async () => { signal(committed()); await vi.advanceTimersByTimeAsync(0) })
      verifyActive(version)
    }
    const receiveViewer = async () => {
      role = "viewer"
      const signal = vi.mocked(subscribeJazzCanvas).mock.calls[0]?.[1]
      if (!signal) throw new Error("expected subscribed invalidation")
      await act(async () => { signal(committed()); await vi.advanceTimersByTimeAsync(0) })
      verifyActive(1)
      expect(callbacks.roles.at(-1)).toBe("viewer")
    }
    const rejectOwnCreate = async () => {
      canonical = structuredClone(requests[0].row)
      settled = true
      await act(async () => {
        requests[0].reject(new TypeError("create response unavailable"))
        await vi.advanceTimersByTimeAsync(0)
      })
      // Even if the later accepted read looks exactly like our request, it
      // does not independently prove a successful response to that call.
      expect(readConfirmedRecordVersion(store, id)).toBe(1)
    }
    const escape = async () => {
      await act(async () => {
        textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        await vi.advanceTimersByTimeAsync(250)
      })
    }
    const evidence = async (scenario: string) => {
      const queued = await outbox.list(scope)
      const patchCalls = vi.mocked(patchJazzCanvasMarkdown).mock.calls
      const updateCalls = vi.mocked(updateJazzCanvasEntity).mock.calls
      console.info("FIRST_TEXT_CREATE_EVIDENCE", JSON.stringify({
        scenario, id, created: vi.mocked(createJazzCanvasEntity).mock.calls.length,
        ownCreateAcknowledged: settled, confirmedVersion: readConfirmedRecordVersion(store, id),
        canonicalOwner: canonical?.updatedBy, canonicalVersion: canonical?.version,
        canonicalBody: canonical?.payload.content, scene: store.getNode(nodeId)?.content,
        editorStillOpen: container.querySelector("textarea") === textarea, input: textarea.value,
        status: container.querySelector('[role="status"]')?.textContent,
        changes: changeBatches.flatMap(b => b.ops.map(op => op.type)),
        patchCalls: patchCalls.map(([, id, baseVersion, , patch]) => ({ id, baseVersion, patch })),
        expectedHeight,
        genericWrites: updateCalls.map(([, id, baseVersion, payload]) => ({ id, baseVersion,
          content: payload.content, properties: payload.properties })),
        queued: queued.map(row => ({ expectedVersion: row.expectedVersion, patch: row.patch, state: row.state })),
      }))
      return { queued, patchCalls, updateCalls }
    }
    const switchView = async (view: "page" | "board") => {
      transition.selectView(view)
      await act(async () => {
        root.render(<Probe showBoard={view === "board"}/>)
        await vi.advanceTimersByTimeAsync(0)
      })
      transition.closeMenu()
      // Let the actual adapter's first animation frame mark the restored
      // draft applied, as it would before a visible user click. The existing
      // StrictMode teardown guard deliberately re-parks an unapplied draft.
      if (view === "board") await act(async () => { await vi.advanceTimersByTimeAsync(20) })
    }
    const cleanup = async () => {
      if (!settled) await act(async () => {
        requests[0]?.reject(new JazzCanvasApiError(409, "create", "Canvas entity exists"))
        await vi.advanceTimersByTimeAsync(0)
      })
      unsubscribe()
      vi.mocked(createJazzCanvasEntity).mockReset()
      vi.mocked(updateJazzCanvasEntity).mockReset()
      vi.unstubAllEnvs(); vi.unstubAllGlobals()
    }
    return { id, textarea, input, expectedHeight, acceptOwnCreate, receivePeer, receiveViewer, rejectOwnCreate, escape, evidence, switchView, cleanup }
  }

  it("saves first text exactly once after its own pending create is confirmed at v1", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      await active.acceptOwnCreate()
      await active.escape()
      const { queued, patchCalls, updateCalls } = await active.evidence("own-v1-ack-readback-first-text")
      expect(createJazzCanvasEntity).toHaveBeenCalledTimes(1)
      // Either legitimate body-only Save or the actual geometry-bearing
      // generic CAS, but exactly one write from own confirmed v1.
      expect(patchCalls.length + updateCalls.length).toBe(1)
      if (patchCalls.length) {
        expect(patchCalls[0]).toEqual([BOARD_ID, active.id, 1, expect.any(String), { content_markdown: active.input }])
      } else {
        expect(updateCalls[0]).toEqual([BOARD_ID, active.id, 1, expect.objectContaining({
          content: { markdown: active.input },
          properties: expect.objectContaining({ nodeSize: { type: "size", size: { width: 150, height: active.expectedHeight } } }),
        })])
      }
      expect(queued).toEqual([])
      expect(readConfirmedRecordVersion(store, active.id)).toBe(2)
      expect(store.getNode(asNodeId(active.id))?.content).toBe(active.input)
      expect(store.getInteractionState().mode).toBe("idle")
      expect(container.querySelector('[role="status"]')).toBeNull()
    } finally { await active.cleanup() }
  })

  it("never saves first text over an unproven peer v1 while its own create remains unacknowledged", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      await active.receivePeer(1, "peer")
      await active.escape()
      const { queued, patchCalls } = await active.evidence("unacknowledged-create-peer-v1")
      expect(createJazzCanvasEntity).toHaveBeenCalledTimes(1)
      expect(patchCalls).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(queued).toEqual([])
      expect(readConfirmedRecordVersion(store, active.id)).toBe(1)
      expect(readCommunityPageProjection(store)?.records[0].payload.content).toEqual({ markdown: "peer" })
      expect(container.querySelector("textarea")).toBe(active.textarea)
      expect(active.textarea.value).toBe(active.input)
    } finally { await active.cleanup() }
  })

  it("never saves first text over a peer v2 after its own confirmed create v1", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      await active.acceptOwnCreate()
      await active.receivePeer(2, "10:30")
      await active.escape()
      const { queued, patchCalls } = await active.evidence("own-v1-then-peer-v2")
      expect(createJazzCanvasEntity).toHaveBeenCalledTimes(1)
      expect(patchCalls).toEqual([])
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      expect(queued).toEqual([])
      expect(readConfirmedRecordVersion(store, active.id)).toBe(2)
      expect(store.getNode(asNodeId(active.id))?.content).toBe("10:30")
      expect(container.querySelector("textarea")).toBe(active.textarea)
      expect(active.textarea.value).toBe(active.input)
    } finally { await active.cleanup() }
  })

  it("never saves first text over a same-account lookalike v1 before the own create ACK", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      await active.receivePeer(1, "", ACCOUNT_ID)
      await active.escape()
      const { queued, patchCalls, updateCalls } = await active.evidence("same-account-lookalike-v1-no-ack")
      expect(patchCalls).toEqual([])
      expect(updateCalls).toEqual([])
      expect(queued).toEqual([])
      expect(container.querySelector("textarea")).toBe(active.textarea)
      expect(active.textarea.value).toBe(active.input)
    } finally { await active.cleanup() }
  })

  it("never saves first text on a create response with the wrong actor", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      await active.acceptOwnCreate(row => ({ ...row, updatedBy: "account-b" }))
      await active.escape()
      const { queued, patchCalls, updateCalls } = await active.evidence("own-create-ack-wrong-actor")
      expect(patchCalls).toEqual([])
      expect(updateCalls).toEqual([])
      expect(queued).toEqual([])
      expect(container.querySelector("textarea")).toBe(active.textarea)
      expect(active.textarea.value).toBe(active.input)
    } finally { await active.cleanup() }
  })

  it("never saves first text on a create response with different geometry", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      await active.acceptOwnCreate(row => ({ ...row, payload: { ...row.payload,
        properties: { ...row.payload.properties as Record<string, unknown>, nodeSize: { type: "size", size: { width: 777, height: 20 } } },
      } }))
      await active.escape()
      const { queued, patchCalls, updateCalls } = await active.evidence("own-create-ack-different-geometry")
      expect(patchCalls).toEqual([])
      expect(updateCalls).toEqual([])
      expect(queued).toEqual([])
      expect(container.querySelector("textarea")).toBe(active.textarea)
    } finally { await active.cleanup() }
  })

  it("never saves first text when the direct create outcome is unknown", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      await active.rejectOwnCreate()
      await active.escape()
      const { queued, patchCalls, updateCalls } = await active.evidence("own-create-unknown-later-lookalike")
      expect(patchCalls).toEqual([])
      expect(updateCalls).toEqual([])
      expect(queued).toEqual([])
      expect(container.querySelector("textarea")).toBe(active.textarea)
    } finally { await active.cleanup() }
  })

  it("never saves first text after the accepted read becomes Viewer", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      await active.acceptOwnCreate()
      await active.receiveViewer()
      await active.escape()
      const { queued, patchCalls, updateCalls } = await active.evidence("own-v1-now-viewer")
      expect(patchCalls).toEqual([])
      expect(updateCalls).toEqual([])
      expect(queued).toEqual([])
      expect(container.querySelector("textarea")).toBe(active.textarea)
    } finally { await active.cleanup() }
  })

  it("closes unchanged first text after its own confirmed create without another write", async () => {
    const active = await mountPendingFirstTextCreate("")
    try {
      await active.acceptOwnCreate()
      await active.escape()
      const { queued, patchCalls, updateCalls } = await active.evidence("unchanged-own-v1")
      expect(patchCalls).toEqual([])
      expect(updateCalls).toEqual([])
      expect(queued).toEqual([])
      expect(store.getInteractionState().mode).toBe("idle")
      expect(readConfirmedRecordVersion(store, active.id)).toBe(1)
    } finally { await active.cleanup() }
  })

  it("keeps a second first text draft recoverable before the initial own-create and first edit converge", async () => {
    const active = await mountPendingFirstTextCreate()
    try {
      // The first local editor still has its genuine pending create token;
      // its actual content+geometry change may be queued before create ACK.
      await active.escape()
      expect(store.getNode(asNodeId(active.id))?.content).toBe(active.input)
      expect(readConfirmedRecordVersion(store, active.id)).toBeNull()
      expect(container.querySelector("textarea")).toBeNull()
      act(() => store.beginEdit(asNodeId(active.id)))
      const second = container.querySelector("textarea")
      expect(second?.value).toBe(active.input)
      if (!second) throw new Error("second real editor missing")
      await act(async () => {
        second.value = "11:00"
        second.dispatchEvent(new Event("input", { bubbles: true }))
        second.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        await vi.advanceTimersByTimeAsync(0)
      })
      // This second preimage has not yet been confirmed or painted; keeping
      // it recoverable is safer than rebinding it to the first ACK/readback.
      expect(container.querySelector("textarea")).toBe(second)
      expect(second.value).toBe("11:00")
      expect(container.querySelector('[role="status"]')?.textContent).toContain("changed")
      expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
      await active.acceptOwnCreate(row => row, false)
      await act(async () => { await vi.advanceTimersByTimeAsync(250) })
      const { queued, patchCalls, updateCalls } = await active.evidence("pre-ack-first-edit-only")
      expect(patchCalls).toEqual([])
      expect(updateCalls).toEqual([[BOARD_ID, active.id, 1, expect.objectContaining({ content: { markdown: active.input } })]])
      expect(queued).toEqual([])
      expect(readConfirmedRecordVersion(store, active.id)).toBe(2)
      expect(store.getNode(asNodeId(active.id))?.content).toBe(active.input)
      second.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      expect(container.querySelector("textarea")).toBe(second)
      expect(second.value).toBe("11:00")
      expect(updateJazzCanvasEntity).toHaveBeenCalledTimes(1)
      // Park and restore this still-recoverable edit using the real
      // transition and real EditorMount unmount/remount. It must not be
      // rebound to the now-confirmed v2 just because we changed views.
      await active.switchView("page")
      expect(container.querySelector("textarea")).toBeNull()
      await active.switchView("board")
      const recovered = container.querySelector("textarea")
      expect(recovered).not.toBe(second)
      expect(recovered?.value).toBe("11:00")
      if (!recovered) throw new Error("parked draft did not restore")
      expect(recovered.ownerDocument.activeElement).toBe(recovered)
      await act(async () => {
        recovered.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(container.querySelector("textarea")).toBe(recovered)
      expect(updateJazzCanvasEntity).toHaveBeenCalledTimes(1)
      // Explicitly copy the recoverable input, discard only that draft, then
      // start a NEW edit on the actual current v2. Never retry by silently
      // changing the original unresolved draft's base.
      const copy = recovered.value
      const discard = [...container.querySelectorAll("button")].find(button => button.textContent === "Discard local draft")
      expect(discard).toBeTruthy()
      act(() => discard?.click())
      expect(container.querySelector("textarea")).toBeNull()
      act(() => store.beginEdit(asNodeId(active.id)))
      const fresh = container.querySelector("textarea")
      expect(fresh?.value).toBe(active.input)
      if (!fresh) throw new Error("fresh editor missing")
      await act(async () => {
        fresh.value = copy
        fresh.dispatchEvent(new Event("input", { bubbles: true }))
        fresh.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        await vi.advanceTimersByTimeAsync(250)
      })
      const extraPatches = vi.mocked(patchJazzCanvasMarkdown).mock.calls
      const extraUpdates = vi.mocked(updateJazzCanvasEntity).mock.calls.slice(1)
      expect(extraPatches.length + extraUpdates.length).toBe(1)
      if (extraPatches.length) {
        expect(extraPatches[0]).toEqual([BOARD_ID, active.id, 2, expect.any(String), { content_markdown: "11:00" }])
      } else {
        expect(extraUpdates[0]).toEqual([BOARD_ID, active.id, 2, expect.objectContaining({ content: { markdown: "11:00" } })])
      }
      expect(readConfirmedRecordVersion(store, active.id)).toBe(3)
      expect(store.getNode(asNodeId(active.id))?.content).toBe("11:00")
      expect(container.querySelector("textarea")).toBeNull()
    } finally { await active.cleanup() }
  })

  it("uses connection state for hydrated community read network errors but surfaces HTTP errors", async () => {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    try {
      let refresh: (() => void) | undefined
      vi.mocked(subscribeJazzCanvas).mockImplementation((_boardId, callback) => {
        refresh = () => callback(snapshot())
        return () => {}
      })
      const connection = vi.fn()
      mount(connection)
      await waitForReady()
      vi.mocked(loadJazzCanvas).mockRejectedValueOnce(new JazzCanvasReadNetworkError(new TypeError("Failed to fetch")))
      await act(async () => { refresh?.() })
      expect(connection).toHaveBeenLastCalledWith("reconnecting")
      expect(callbacks.errors).toEqual([])
      await act(async () => { refresh?.() })
      expect(connection).toHaveBeenLastCalledWith("live")
      vi.mocked(loadJazzCanvas).mockRejectedValueOnce(new JazzCanvasApiError(500, "load"))
      await act(async () => { refresh?.() })
      expect(callbacks.errors).toContain("Jazz load failed with HTTP 500")
    } finally { vi.unstubAllEnvs() }
  })

  it("surfaces the community initial-load network failure", async () => {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    try {
      vi.mocked(loadJazzCanvas).mockRejectedValueOnce(new JazzCanvasReadNetworkError(new TypeError("Failed to fetch")))
      mount()
      await vi.waitFor(() => expect(callbacks.errors).toContain("Failed to fetch"))
    } finally { vi.unstubAllEnvs() }
  })

  it("projects only the account-bound canonical read, and clears on read-access revocation", async () => {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    try {
      let onStream: (() => void) | undefined
      vi.mocked(subscribeJazzCanvas).mockImplementation((_boardId, callback) => {
        onStream = () => callback(snapshot())
        return () => {}
      })
      mount()
      await waitForReady()
      expect(loadJazzCanvas).toHaveBeenCalledWith(BOARD_ID, ACCOUNT_ID)
      expect(readCommunityPageProjection(store)?.records[0].version).toBe(3)
      let finishSlow: ((value: JazzCanvasSnapshot) => void) | undefined
      vi.mocked(loadJazzCanvas).mockImplementationOnce(() => new Promise(resolve => { finishSlow = resolve }))
      await act(async () => { onStream?.() })
      vi.mocked(loadJazzCanvas).mockResolvedValueOnce(snapshot(record(4, "newer")))
      await act(async () => { onStream?.() })
      expect(readCommunityPageProjection(store)?.records[0].version).toBe(4)
      await act(async () => { finishSlow?.(snapshot(record(2))) })
      expect(readCommunityPageProjection(store)?.records[0].version).toBe(4)
      vi.mocked(loadJazzCanvas).mockRejectedValueOnce(new JazzCanvasApiError(403, "read"))
      await act(async () => { onStream?.() })
      expect(readCommunityPageProjection(store)).toBeNull()
    } finally {
      vi.unstubAllEnvs()
    }
  })


  it("publishes the canonical deletion through a 409 and reconnect without discarding the editor draft", async () => {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    const id = (n: number) => n.toString(16).padStart(32, "0")
    const ride = id(1), finish = id(2), applet = id(3), arrow = id(4)
    function row(id: string, patch: JazzCanvasRecord["payload"] = {}): JazzCanvasRecord {
      const base = record(3, "10:00")
      return { ...base, id, kind: patch.type === "link" ? "link" : "node",
        payload: { ...base.payload, id, ...patch } }
    }
    const source = `<Widget data={{ communityPage: { noteIds: ["${ride}", "${finish}"], linkIds: ["${arrow}"] } }}><div /></Widget>`
    const entities = [
      row(ride), row(finish, {content: {markdown: "Finish"}}),
      row(applet, {style: {type: "applet"}, content: {markdown: source}}),
      row(arrow, {type: "link", source: ride, target: finish,
        style: {type: "arrow", pathStyle: "bezier", sourceArrowhead: "none", targetArrowhead: "arrow-filled", strokeColor: "#111", strokeWidth: 2},
        properties: {edgeControlPoint: {type: "position"}}}),
    ]
    const before = {...snapshot(), entities}
    const after = {...before, entities: entities.filter(entity => entity.id !== ride && entity.id !== arrow)}
    const scope = { accountId: ACCOUNT_ID, subjectId: identity.id, boardId: BOARD_ID }
    const outbox = new JazzNoteOutbox(engine)
    const draft = "unsaved editor text"
    const Probe = () => {
      useJazzCanvasSync(store, BOARD_ID, true, null, {
        onRole: () => {}, onReady: () => {callbacks.ready++},
        onError: message => callbacks.errors.push(message), onAccessRemoved: () => {},
      })
      return <CanvasProvider store={store}>
        <CommunityPageSurface density="full"/>
        <CommunityPageSurface density="preview" appletId={applet}/>
      </CanvasProvider>
    }
    useBoardAppStore.getState().setBoardScope({boardId: BOARD_ID, rootId: null})
    useBoardAppStore.getState().setBoardVisibility("private")
    useBoardAppStore.getState().setBoardRole("owner")
    try {
      vi.mocked(loadJazzCanvas).mockResolvedValue(before)
      let rejectPatch!: (error: Error) => void
      vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(() => new Promise((_res, reject) => {rejectPatch = reject}))
      await act(async () => {root.render(<Probe/>)})
      await waitForReady()
      const cells = () => [...container.querySelectorAll(`[data-entity-id="${ride}"] article p`)].map(node => node.textContent)
      expect(cells()).toEqual(["10:00", "10:00"])
      act(() => store.updateNode(asNodeId(ride), { content: draft }))
      await vi.waitFor(() => expect(rejectPatch).toBeTypeOf("function"))
      const signal = () => vi.mocked(subscribeJazzCanvas).mock.calls[0][1](before)

      // An SSE invalidation while our PATCH is *still in flight* fetches another
      // editor's saved time. The editor's recoverable local scene stays untouched.
      const newer = {...before, entities: entities.map(entity => entity.id !== ride ? entity : {
        ...entity, version: 4, payload: {...entity.payload, content: {markdown: "10:30"}},
      })}
      vi.mocked(loadJazzCanvas).mockResolvedValue(newer)
      await act(async () => {signal()})
      expect(cells()).toEqual(["10:30", "10:30"])
      expect(store.getNode(asNodeId(ride))?.content).toBe(draft)

      await act(async () => {rejectPatch(new JazzCanvasApiError(409, "patch"))})
      await vi.waitFor(() => expect(callbacks.errors.some(message => message.includes("Editing suspended"))).toBe(true))
      let finishSlow!: (snapshot: JazzCanvasSnapshot) => void
      vi.mocked(loadJazzCanvas).mockImplementationOnce(() => new Promise(resolve => {finishSlow = resolve}))
      await act(async () => {signal()})
      expect(finishSlow).toBeTypeOf("function")
      // Remote deletion with the conflict still open. Even reconnect can send the
      // old SSE payload: it is only a signal, never the canonical entity source.
      vi.mocked(loadJazzCanvas).mockResolvedValue(after)
      await act(async () => {signal()})
      expect(cells()).toEqual([])
      expect(readCommunityPageProjection(store)?.records.map(record => record.id)).not.toContain(ride)
      await act(async () => {finishSlow(newer); signal()})
      expect(cells()).toEqual([])
      expect(store.getNode(asNodeId(ride))?.content).toBe(draft)
      expect(await outbox.list(scope)).toMatchObject([{entityId: ride, state: "conflict", patch: {content_markdown: draft}}])
      expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(1)
    } finally {
      act(() => useBoardAppStore.getState().setBoardScope({}))
      vi.unstubAllEnvs()
    }
  })

  it.each([401, 403])("a read %s clears the projection and a pending old GET cannot restore it", async status => {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    try {
      mount()
      await waitForReady()
      const signal = () => vi.mocked(subscribeJazzCanvas).mock.calls[0][1](snapshot())
      let finishSlow!: (snapshot: JazzCanvasSnapshot) => void
      vi.mocked(loadJazzCanvas).mockImplementationOnce(() => new Promise(resolve => {finishSlow = resolve}))
      await act(async () => {signal()})
      expect(readCommunityPageProjection(store)?.accountId).toBe(ACCOUNT_ID)
      vi.mocked(loadJazzCanvas).mockRejectedValueOnce(new JazzCanvasApiError(status, "read"))
      await act(async () => {signal()})
      expect(readCommunityPageProjection(store)).toBeNull()
      await act(async () => {finishSlow(snapshot()); signal()})
      expect(readCommunityPageProjection(store)).toBeNull()
    } finally {vi.unstubAllEnvs()}
  })

  it("an empty post-paint journal check does not discard an already-started newer GET", async () => {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    try {
      mount()
      await waitForReady()
      const signal = () => vi.mocked(subscribeJazzCanvas).mock.calls[0][1](snapshot())
      let first!: (snapshot: JazzCanvasSnapshot) => void
      let second!: (snapshot: JazzCanvasSnapshot) => void
      vi.mocked(loadJazzCanvas)
        .mockImplementationOnce(() => new Promise(resolve => {first = resolve}))
        .mockImplementationOnce(() => new Promise(resolve => {second = resolve}))
      await act(async () => {signal(); signal()})
      await act(async () => {first(snapshot(record(4)))})
      expect(readCommunityPageProjection(store)?.records[0].version).toBe(4)
      await act(async () => {second({...snapshot(), entities: []})})
      expect(readCommunityPageProjection(store)?.records).toEqual([])
      expect(store.getAllNodes()).toHaveLength(0)
    } finally {vi.unstubAllEnvs()}
  })

  it("accepts checked records before a dirty scene flush without publishing malformed rows", async () => {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    vi.useFakeTimers()
    try {
      mount()
      await act(async () => {await vi.advanceTimersByTimeAsync(0)})
      expect(callbacks.ready).toBe(1)
      act(() => store.updateNode(asNodeId(NOTE_ID), { x: 40 }))
      const signal = () => vi.mocked(subscribeJazzCanvas).mock.calls[0][1](snapshot())
      const invalid = record(5)
      invalid.payload.graphUid = "foreign"
      vi.mocked(loadJazzCanvas).mockResolvedValueOnce(snapshot(invalid))
      await act(async () => {signal()})
      expect(readCommunityPageProjection(store)?.records[0].version).toBe(3)
      expect(callbacks.errors.at(-1)).toMatch(/scope mismatch/)
      vi.mocked(loadJazzCanvas).mockResolvedValueOnce(snapshot(record(4, "peer edit")))
      await act(async () => {signal()})
      expect(readCommunityPageProjection(store)?.records[0].version).toBe(4)
      expect(store.getNode(asNodeId(NOTE_ID))?.x).toBe(40)
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    } finally {vi.unstubAllEnvs()}
  })

  it("switching layers drops the old view immediately; late replies belong to the old lease", async () => {
    vi.stubEnv("VITE_DIM0_COMMUNITY_PAGE", "1")
    const Probe = ({layer}: {layer: string | null}) => {
      useJazzCanvasSync(store, BOARD_ID, true, layer, {
        onRole: () => {}, onReady: () => { callbacks.ready++ }, onError: () => {}, onAccessRemoved: () => {},
      })
      return null
    }
    try {
      await act(async () => {root.render(<Probe layer={null}/>)})
      await waitForReady()
      expect(readCommunityPageProjection(store)?.records).toHaveLength(1)
      let finishOld!: (snapshot: JazzCanvasSnapshot) => void
      let finishNew!: (snapshot: JazzCanvasSnapshot) => void
      vi.mocked(loadJazzCanvas).mockImplementationOnce(() => new Promise(resolve => {finishOld = resolve}))
      await act(async () => {vi.mocked(subscribeJazzCanvas).mock.calls[0][1](snapshot())})
      vi.mocked(loadJazzCanvas).mockImplementationOnce(() => new Promise(resolve => {finishNew = resolve}))
      await act(async () => {root.render(<Probe layer="new-layer"/>)})
      expect(readCommunityPageProjection(store)).toBeNull()
      await act(async () => {finishOld(snapshot())})
      expect(readCommunityPageProjection(store)).toBeNull()
      await act(async () => {finishNew(snapshot())})
      expect(readCommunityPageProjection(store)).toMatchObject({rootId: "new-layer", accountId: ACCOUNT_ID, records: []})
    } finally {vi.unstubAllEnvs()}
  })

  it("drains an exact title receipt and refreshes the canonical live note without generic mutation",async()=>{
    const queue=new JazzNoteOutbox(engine),scope={subjectId:identity.id,accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const saved=await queue.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"title-request",patch:{label_markdown:"Renamed"}})
    const canonical=record(4)
    canonical.updatedBy=ACCOUNT_ID;canonical.payload.label={markdown:"Renamed"}
    vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{
      vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(canonical))
      return {...canonical,receiptId:"title-receipt",eventId:"title-event",previousVersion:3,replayed:false}
    })
    mount();await waitForReady()
    await vi.waitFor(async()=>expect(await queue.list(scope)).toEqual([]))
    await vi.waitFor(()=>expect(callbacks.roles.at(-1)).toBe("owner"))
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(BOARD_ID,NOTE_ID,3,saved.requestId,saved.patch,ACCOUNT_ID)
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    expect((store.getNode(asNodeId(NOTE_ID))?.data as {label?:unknown}|undefined)?.label).toEqual({markdown:"Renamed"})
  })
  it("drains two strict text drafts in order after the first exact receipt, keeping live canvas canonical",async()=>{
    const queue=new JazzNoteOutbox(engine),scope={subjectId:identity.id,accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const first=await queue.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"first",patch:{label_markdown:"First",content_markdown:"First body"}})
    const second=await queue.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"second",patch:{label_markdown:"Second",content_markdown:"Second body"},appendAfter:first})
    const afterFirst=record(4,"First body"),afterSecond=record(5,"Second body")
    afterFirst.updatedBy=ACCOUNT_ID;afterFirst.payload.label={markdown:"First"}
    afterSecond.updatedBy=ACCOUNT_ID;afterSecond.payload.label={markdown:"Second"}
    vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{
      expect(await queue.list(scope)).toEqual([first,second])
      vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(afterFirst))
      return {...afterFirst,receiptId:"first-receipt",eventId:"first-event",previousVersion:3,replayed:false}
    }).mockImplementationOnce(async()=>{
      expect(await queue.list(scope)).toEqual([second])
      vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(afterSecond))
      return {...afterSecond,receiptId:"second-receipt",eventId:"second-event",previousVersion:4,replayed:false}
    })
    mount();await waitForReady()
    await vi.waitFor(async()=>expect(await queue.list(scope)).toEqual([]))
    await vi.waitFor(()=>expect(callbacks.roles.at(-1)).toBe("owner"))
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([
      [BOARD_ID,NOTE_ID,3,first.requestId,first.patch,ACCOUNT_ID],
      [BOARD_ID,NOTE_ID,4,second.requestId,second.patch,ACCOUNT_ID],
    ])
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    const node=store.getNode(asNodeId(NOTE_ID))
    expect(node?.content).toBe("Second body")
    expect((node?.data as {label?:unknown}|undefined)?.label).toEqual({markdown:"Second"})
  })

  it("retains a title draft on viewer downgrade without sending any patch",async()=>{
    const queue=new JazzNoteOutbox(engine),scope={subjectId:identity.id,accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const saved=await queue.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"title-viewer",patch:{label_markdown:"Local draft"}})
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(record(),"viewer"))
    mount();await waitForReady()
    await vi.waitFor(async()=>expect(await queue.list(scope)).toEqual([{...saved,state:"conflict"}]))
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    expect((store.getNode(asNodeId(NOTE_ID))?.data as {label?:unknown}|undefined)?.label).toEqual({markdown:"Note"})
  })

  it("drains the atomic pair via one receipt and refreshes both canonical fields",async()=>{
    const queue=new JazzNoteOutbox(engine),scope={subjectId:identity.id,accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const saved=await queue.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"pair-request",patch:{label_markdown:"Renamed",content_markdown:"Rewritten"}})
    const canonical=record(4,"Rewritten")
    canonical.updatedBy=ACCOUNT_ID;canonical.payload.label={markdown:"Renamed"}
    vi.mocked(patchJazzCanvasMarkdown).mockImplementationOnce(async()=>{
      vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(canonical))
      return {...canonical,receiptId:"pair-receipt",eventId:"pair-event",previousVersion:3,replayed:false}
    })
    mount();await waitForReady()
    await vi.waitFor(async()=>expect(await queue.list(scope)).toEqual([]))
    await vi.waitFor(()=>expect(callbacks.roles.at(-1)).toBe("owner"))
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledExactlyOnceWith(BOARD_ID,NOTE_ID,3,saved.requestId,saved.patch,ACCOUNT_ID)
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    const node=store.getNode(asNodeId(NOTE_ID))
    expect((node?.data as {label?:unknown}|undefined)?.label).toEqual({markdown:"Renamed"})
    expect(node?.content).toBe("Rewritten")
  })
  it("never overlays either paired field on the canonical canvas after downgrade",async()=>{
    const queue=new JazzNoteOutbox(engine),scope={subjectId:identity.id,accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const saved=await queue.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"pair-viewer",patch:{label_markdown:"Local title",content_markdown:"Local body"}})
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(record(),"viewer"))
    mount();await waitForReady()
    await vi.waitFor(async()=>expect(await queue.list(scope)).toEqual([{...saved,state:"conflict"}]))
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    const node=store.getNode(asNodeId(NOTE_ID))
    expect((node?.data as {label?:unknown}|undefined)?.label).toEqual({markdown:"Note"})
    expect(node?.content).toBe("committed")
  })

  it("a reviewed body-only replacement is subject-bound, strictly acknowledged and never overlaid on viewer downgrade",async()=>{
    const queue=new JazzNoteOutbox(engine),scope={subjectId:identity.id,accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const old=await queue.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"original-body",patch:{content_markdown:"Local draft"}})
    await queue.markConflict(old)
    const replacement=await queue.resolveTextConflict(scope,{...old,state:"conflict"},4,"apply-draft","reviewed-body",()=>{})
    expect(replacement).toMatchObject({subjectId:identity.id,expectedVersion:4,reviewedFrom:"original-body"})
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(record(4,"Canonical newer"),"viewer"))
    mount();await waitForReady()
    await vi.waitFor(async()=>expect(await queue.list(scope)).toEqual([{...replacement,state:"conflict"}]))
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled();expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    const node=store.getNode(asNodeId(NOTE_ID))
    expect(node?.content).toBe("Canonical newer")
    expect((node?.data as {label?:unknown}|undefined)?.label).toEqual({markdown:"Note"})
  })

  it("reviewed geometry remains canonical and sends zero writes after viewer downgrade",async()=>{
    const queue=new JazzNoteOutbox(engine),scope={subjectId:identity.id,accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const old=await queue.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"original-move",patch:{position:{x:140,y:160}}})
    await queue.markConflict(old)
    const replacement=await queue.resolveGeometryConflict(scope,{...old,state:"conflict"},4,"apply-draft","reviewed-move",()=>{})
    expect(replacement).toMatchObject({subjectId:identity.id,expectedVersion:4,reviewedFrom:"original-move"})
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(record(4,"Canonical newer"),"viewer"))
    mount();await waitForReady()
    await vi.waitFor(async()=>expect(await queue.list(scope)).toEqual([{...replacement,state:"conflict"}]))
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled();expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    const node=store.getNode(asNodeId(NOTE_ID))
    expect(node?.content).toBe("Canonical newer")
    expect(node?.x).toBe(0);expect(node?.y).toBe(0)
  })

  it("retries a rejected identity initialization and drains only that account", async () => {
    const otherQueue = new JazzNoteOutbox(engine)
    await otherQueue.enqueue({
      accountId: "account-b", boardId: BOARD_ID, entityId: NOTE_ID,
      baseVersion: 3, requestId: "request-b", patch: { content_markdown: "B account" },
    })
    await new JazzNoteOutbox(engine).enqueue({
      accountId: ACCOUNT_ID, boardId: BOARD_ID, entityId: NOTE_ID,
      baseVersion: 3, requestId: "request-a", patch: { content_markdown: "A account" },
    })
    vi.mocked(currentJazzIdentity)
      .mockRejectedValueOnce(new Error("temporary identity failure"))
      .mockResolvedValue(identity)
    mount()
    await waitForReady()
    await vi.waitFor(() => expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(1))
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledWith(
      BOARD_ID, NOTE_ID, 3, "request-a", { content_markdown: "A account" },
    )
    expect(await new JazzNoteOutbox(engine).list({ accountId: ACCOUNT_ID, boardId: BOARD_ID })).toEqual([])
    expect(await new JazzNoteOutbox(engine).list({ accountId: "account-b", boardId: BOARD_ID }))
      .toHaveLength(1)
  })

  it("keeps the active generation barrier until a newer accepted terminal snapshot", async () => {
    let invalidate: ((snapshot: JazzCanvasSnapshot) => void) | undefined
    vi.mocked(subscribeJazzCanvas).mockImplementation((_board, onSnapshot) => {
      invalidate = onSnapshot
      return () => {}
    })
    vi.mocked(loadJazzCanvas).mockResolvedValue({ ...snapshot(), generation: { active: true, revision: 1 } })
    mount()
    await waitForReady()
    expect(isGenerationActive(store)).toBe(true)
    vi.mocked(loadJazzCanvas).mockResolvedValueOnce({ ...snapshot(), generation: { active: false, revision: 2 } })
    await act(async () => { invalidate?.(snapshot()) })
    await vi.waitFor(() => expect(isGenerationActive(store)).toBe(false))
    vi.mocked(loadJazzCanvas).mockResolvedValueOnce({ ...snapshot(), generation: { active: true, revision: 1 } })
    await act(async () => { invalidate?.(snapshot()) })
    expect(isGenerationActive(store)).toBe(false)
  })

  it("applies an active barrier before generation entities and accepts only newer terminal snapshots", async () => {
    let invalidate: ((snapshot: JazzCanvasSnapshot) => void) | undefined
    vi.mocked(subscribeJazzCanvas).mockImplementation((_board, onSnapshot) => {
      invalidate = onSnapshot
      return () => {}
    })
    vi.mocked(loadJazzCanvas).mockResolvedValue({ ...snapshot(), generation: { active: true, revision: 1 } })
    mount()
    await waitForReady()
    expect(isGenerationActive(store)).toBe(true)
    vi.mocked(loadJazzCanvas).mockResolvedValueOnce({ ...snapshot(record(4)), generation: { active: false, revision: 2 } })
    await act(async () => { invalidate?.(snapshot()) })
    await vi.waitFor(() => expect(isGenerationActive(store)).toBe(false))
    expect(store.getNode(asNodeId(NOTE_ID))).toBeTruthy()
  })


  it("Viewer keeps terminal entities and inactive barrier after an older held partial response", async () => {
    let invalidate: ((snapshot: JazzCanvasSnapshot) => void) | undefined
    vi.mocked(subscribeJazzCanvas).mockImplementation((_board, onSnapshot) => {
      invalidate = onSnapshot
      return () => {}
    })
    const a = record(3)
    const b = { ...record(1), id: "note-b", payload: { ...record(1).payload, id: "note-b" } }
    const partial: JazzCanvasSnapshot = { ...snapshot(a, "viewer"), generation: { active: true, revision: 1 } }
    const terminal: JazzCanvasSnapshot = { ...partial, entities: [a, b], generation: { active: false, revision: 2 } }
    vi.mocked(loadJazzCanvas).mockResolvedValue(partial)
    mount()
    await waitForReady()
    expect(isGenerationActive(store)).toBe(true)
    let release!: (value: JazzCanvasSnapshot) => void
    const held = new Promise<JazzCanvasSnapshot>(resolve => { release = resolve })
    const before = vi.mocked(loadJazzCanvas).mock.calls.length
    vi.mocked(loadJazzCanvas).mockReturnValueOnce(held)
    await act(async () => { invalidate?.(partial) })
    expect(loadJazzCanvas).toHaveBeenCalledTimes(before + 1)
    vi.mocked(loadJazzCanvas).mockResolvedValue(terminal)
    await act(async () => { invalidate?.(terminal) })
    await vi.waitFor(() => expect(store.getNode(asNodeId("note-b"))).toBeTruthy())
    expect(isGenerationActive(store)).toBe(false)
    await act(async () => { release(partial) })
    expect(store.getNode(asNodeId("note-b"))).toBeTruthy()
    expect(isGenerationActive(store)).toBe(false)
    expect(callbacks.errors).toEqual([])
  })

  it("equal-revision stale response cannot resurrect a removed entity or old coordinates", async () => {
    let invalidate: ((snapshot: JazzCanvasSnapshot) => void) | undefined
    vi.mocked(subscribeJazzCanvas).mockImplementation((_board, onSnapshot) => {
      invalidate = onSnapshot
      return () => {}
    })
    const a = record(3)
    const b = { ...record(1), id: "note-b", payload: { ...record(1).payload, id: "note-b" } }
    const initial: JazzCanvasSnapshot = { ...snapshot(a, "viewer"), entities: [a, b], generation: { active: false, revision: 2 } }
    const moved = record(4)
    moved.payload.properties = { ...(moved.payload.properties as Record<string, unknown>), nodePosition: { type: "position", position: { x: 250, y: 0 } } }
    const latest: JazzCanvasSnapshot = { ...initial, entities: [moved] }
    vi.mocked(loadJazzCanvas).mockResolvedValue(initial)
    mount()
    await waitForReady()
    expect(store.getNode(asNodeId("note-b"))).toBeTruthy()
    let release!: (value: JazzCanvasSnapshot) => void
    const held = new Promise<JazzCanvasSnapshot>(resolve => { release = resolve })
    const before = vi.mocked(loadJazzCanvas).mock.calls.length
    vi.mocked(loadJazzCanvas).mockReturnValueOnce(held)
    await act(async () => { invalidate?.(initial) })
    expect(loadJazzCanvas).toHaveBeenCalledTimes(before + 1)
    vi.mocked(loadJazzCanvas).mockResolvedValue(latest)
    await act(async () => { invalidate?.(latest) })
    await vi.waitFor(() => expect(store.getNode(asNodeId(NOTE_ID))?.x).toBe(250))
    expect(store.getNode(asNodeId("note-b"))).toBeFalsy()
    await act(async () => { release(initial) })
    expect(store.getNode(asNodeId(NOTE_ID))?.x).toBe(250)
    expect(store.getNode(asNodeId("note-b"))).toBeFalsy()
    expect(callbacks.errors).toEqual([])
  })

  it("journals an explicit empty body and retains it through conflict overlay", async () => {
    mount()
    await waitForReady()
    await act(async () => {
      store.updateNode(asNodeId(NOTE_ID), { content: "" })
    })
    await vi.waitFor(() => expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(1))
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledWith(
      BOARD_ID, NOTE_ID, 3, expect.any(String), { content_markdown: "" },
    )
    expect(vi.mocked((await import("./jazz-canvas-api")).updateJazzCanvasEntity)).not.toHaveBeenCalled()
  })


  it.each([false, true])("paces failed body replay on the poll, with a dirty sibling: %s", async (moveSibling) => {
    vi.useFakeTimers()
    const outbox = new JazzNoteOutbox(engine)
    const scope = { accountId: ACCOUNT_ID, boardId: BOARD_ID }
    const connection: string[] = []
    let note = record()
    let sibling: JazzCanvasRecord = { ...record(), id: "note-b", payload: { ...record().payload, id: "note-b" } }
    vi.mocked(loadJazzCanvas).mockImplementation(async () => ({ ...snapshot(), entities: [note, sibling] }))
    vi.mocked(patchJazzCanvasMarkdown)
      .mockRejectedValueOnce(new JazzCanvasApiError(503, "patch"))
      .mockImplementationOnce(async () => {
        note = { ...record(4, "draft"), updatedBy: ACCOUNT_ID }
        return { ...note, previousVersion: 3, receiptId: "receipt", eventId: "event", replayed: false }
      })
    if (moveSibling) {
      vi.mocked(updateJazzCanvasEntity).mockImplementationOnce(async (_board, _id, _version, payload) => {
        sibling = { ...sibling, version: 4, payload: { ...payload, version: 4 } }
        return sibling
      })
    }

    mount(status => connection.push(status))
    await vi.advanceTimersByTimeAsync(0)
    expect(callbacks.ready).toBe(1)
    act(() => {
      store.updateNode(asNodeId(NOTE_ID), { content: "draft" })
      if (moveSibling) store.updateNode(asNodeId("note-b"), { x: 100 })
    })
    await vi.advanceTimersByTimeAsync(100)
    const [saved] = await outbox.list(scope)
    expect(saved).toMatchObject({ state: "pending", patch: { content_markdown: "draft" } })
    // An SSE invalidation only proves that reads work. No recursive PATCH.
    vi.mocked(subscribeJazzCanvas).mock.calls[0][1](snapshot())
    await vi.advanceTimersByTimeAsync(1399)
    expect(connection.at(-1)).toBe("reconnecting")
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(1)
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    expect(await outbox.list(scope)).toEqual([saved])

    await vi.advanceTimersByTimeAsync(1)
    const request = [BOARD_ID, NOTE_ID, 3, saved.requestId, saved.patch]
    expect(vi.mocked(patchJazzCanvasMarkdown).mock.calls).toEqual([request, request])
    expect(await outbox.list(scope)).toEqual([])
    expect(connection.at(-1)).toBe("live")
    expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("draft")
    if (moveSibling) {
      expect(updateJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(BOARD_ID, "note-b", 3, expect.any(Object))
      expect(store.getNode(asNodeId("note-b"))?.x).toBe(100)
    } else {
      expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    }
  })


  it("paints a pending draft over a missing content object before freezing on conflict", async () => {
    const outbox = new JazzNoteOutbox(engine)
    const draft = await outbox.enqueue({
      accountId: ACCOUNT_ID, boardId: BOARD_ID, entityId: NOTE_ID,
      baseVersion: 3, requestId: "request-draft", patch: { content_markdown: "recover me" },
    })
    await outbox.markConflict(draft)
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(record(4, "collaborator C", false)))
    mount()
    await waitForReady()
    await vi.waitFor(() => expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("recover me"))
    expect(callbacks.roles.at(-1)).toBe("viewer")
    expect(callbacks.errors.some((message) => message.includes("Copy local draft"))).toBe(true)
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect((await outbox.list({ accountId: ACCOUNT_ID, boardId: BOARD_ID })).map((row) => row.state))
      .toEqual(["conflict"])
  })


  it("replays an offline position via format and refreshes canonical coordinates before reopening editing", async () => {
    const outbox=new JazzNoteOutbox(engine)
    const scope={accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const draft=await outbox.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"move",patch:{position:{x:140,y:160}}})
    vi.mocked(formatJazzCanvasEntity).mockImplementation(async()=>{
      const next=record(4)
      next.payload.properties={...next.payload.properties as object,nodePosition:{type:"position",position:{x:140,y:160}}}
      vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(next))
      return {receiptId:"move",replayed:false,entities:[{id:NOTE_ID,version:4,updatedBy:ACCOUNT_ID}]}
    })
    mount()
    await waitForReady()
    await vi.waitFor(()=>expect(callbacks.roles.at(-1)).toBe("owner"))
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(BOARD_ID,{entity_id:NOTE_ID,expected_version:3,request_id:draft.requestId,patch:draft.patch})
    expect(store.getNode(asNodeId(NOTE_ID))).toMatchObject({x:140,y:160})
    expect(await outbox.list(scope)).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
  })

  it("keeps canonical geometry on a stale offline position conflict",async()=>{
    const outbox=new JazzNoteOutbox(engine)
    const scope={accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const draft=await outbox.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"stale-move",patch:{position:{x:140,y:160}}})
    const remote=record(4)
    remote.payload.properties={...remote.payload.properties as object,nodePosition:{type:"position",position:{x:500,y:310}}}
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(remote))
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(new JazzCanvasApiError(409,"format"))
    mount()
    await waitForReady()
    await vi.waitFor(()=>expect(callbacks.errors.some(message=>message.includes("Geometry draft needs attention"))).toBe(true))
    expect(store.getNode(asNodeId(NOTE_ID))).toMatchObject({x:500,y:310})
    expect(await outbox.list(scope)).toEqual([{...draft,state:"conflict"}])
    expect(callbacks.roles.at(-1)).toBe("viewer")
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
  })

  it("replays an offline size via format and refreshes canonical dimensions before reopening editing", async () => {
    const outbox=new JazzNoteOutbox(engine)
    const scope={accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const draft=await outbox.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"resize",patch:{size:{width:480,height:240}}})
    vi.mocked(formatJazzCanvasEntity).mockImplementation(async()=>{
      const next=record(4)
      next.payload.properties={...next.payload.properties as object,nodeSize:{type:"size",size:{width:480,height:240}}}
      vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(next))
      return {receiptId:"resize",replayed:false,entities:[{id:NOTE_ID,version:4,updatedBy:ACCOUNT_ID}]}
    })
    mount()
    await waitForReady()
    await vi.waitFor(()=>expect(callbacks.roles.at(-1)).toBe("owner"))
    expect(formatJazzCanvasEntity).toHaveBeenCalledExactlyOnceWith(BOARD_ID,{entity_id:NOTE_ID,expected_version:3,request_id:draft.requestId,patch:draft.patch})
    expect(store.getNode(asNodeId(NOTE_ID))).toMatchObject({w:480,h:240,x:0,y:0})
    expect(await outbox.list(scope)).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
  })

  it("keeps canonical geometry on a stale offline size conflict",async()=>{
    const outbox=new JazzNoteOutbox(engine)
    const scope={accountId:ACCOUNT_ID,boardId:BOARD_ID}
    const draft=await outbox.enqueue({...scope,entityId:NOTE_ID,baseVersion:3,requestId:"stale-resize",patch:{size:{width:480,height:240}}})
    const remote=record(4)
    remote.payload.properties={...remote.payload.properties as object,nodeSize:{type:"size",size:{width:600,height:300}}}
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(remote))
    vi.mocked(formatJazzCanvasEntity).mockRejectedValueOnce(new JazzCanvasApiError(409,"format"))
    mount()
    await waitForReady()
    await vi.waitFor(()=>expect(callbacks.errors.some(message=>message.includes("Geometry draft needs attention"))).toBe(true))
    expect(store.getNode(asNodeId(NOTE_ID))).toMatchObject({w:600,h:300,x:0,y:0})
    expect(await outbox.list(scope)).toEqual([{...draft,state:"conflict"}])
    expect(callbacks.roles.at(-1)).toBe("viewer")
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
  })

  it("retains the exact offline resize on a downgraded Viewer snapshot without any write", async () => {
    const outbox = new JazzNoteOutbox(engine)
    const scope = { accountId: ACCOUNT_ID, boardId: BOARD_ID }
    const draft = await outbox.enqueue({ ...scope, entityId: NOTE_ID, baseVersion: 3, requestId: "downgraded-resize", patch: { size: { width: 480, height: 240 } } })
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(record(3), "viewer"))
    mount()
    await waitForReady()
    await vi.waitFor(() => expect(callbacks.errors.some(message => message.includes("Geometry draft needs attention"))).toBe(true))
    expect(await outbox.list(scope)).toEqual([{ ...draft, state: "conflict" }])
    expect(store.getNode(asNodeId(NOTE_ID))).toMatchObject({ w: 240, h: 120, x: 0, y: 0 })
    expect(callbacks.roles.at(-1)).toBe("viewer")
    expect(callbacks.roles).not.toContain("owner")
    expect(callbacks.roles).not.toContain("member")
    expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
    expect(updateJazzCanvasEntity).not.toHaveBeenCalled()
    expect(createJazzCanvasEntity).not.toHaveBeenCalled()
    expect(deleteJazzCanvasEntity).not.toHaveBeenCalled()
  })

  it("keeps later queued drafts intact when the first request conflicts", async () => {
    const outbox = new JazzNoteOutbox(engine)
    await outbox.enqueue({
      accountId: ACCOUNT_ID, boardId: BOARD_ID, entityId: NOTE_ID,
      baseVersion: 3, requestId: "chain-a", patch: { content_markdown: "offline A" },
    })
    await outbox.enqueue({
      accountId: ACCOUNT_ID, boardId: BOARD_ID, entityId: NOTE_ID,
      baseVersion: 3, requestId: "chain-b", patch: { content_markdown: "offline B" },
    })
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot(record(4, "collaborator C")))
    vi.mocked(patchJazzCanvasMarkdown).mockRejectedValue(new JazzCanvasApiError(409, "conflict"))
    mount()
    await waitForReady()
    await vi.waitFor(() => expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(1))
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledWith(
      BOARD_ID, NOTE_ID, 3, "chain-a", { content_markdown: "offline A" },
    )
    expect((await outbox.list({ accountId: ACCOUNT_ID, boardId: BOARD_ID })).map(({ requestId, state }) => [requestId, state]))
      .toEqual([["chain-a", "conflict"], ["chain-b", "pending"]])
    expect((await outbox.list({ accountId: ACCOUNT_ID, boardId: BOARD_ID })).filter((row) => row.entityId === NOTE_ID).at(-1)?.patch)
      .toEqual({content_markdown:"offline B"})
    await vi.waitFor(() => expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("offline B"))
    expect(callbacks.errors.some((message) => message.includes("Copy local draft"))).toBe(true)
    expect(callbacks.roles.at(-1)).toBe("viewer")

    await act(async () => root.unmount())
    store = createCanvasStore()
    root = createRoot(container)
    callbacks.ready = 0
    mount()
    await waitForReady()
    await vi.waitFor(() => expect(store.getNode(asNodeId(NOTE_ID))?.content).toBe("offline B"))
    expect(callbacks.roles.at(-1)).toBe("viewer")
    expect(patchJazzCanvasMarkdown).toHaveBeenCalledTimes(1)
  })
})
