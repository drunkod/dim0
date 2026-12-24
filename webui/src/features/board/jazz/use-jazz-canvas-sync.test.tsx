import { act } from "react"
import { Canvas, CanvasProvider } from "@canvas-harness/react"
import { CommunityPageSurface } from "../community-page/community-page-surface"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { asNodeId, createCanvasStore, type CanvasStore, type OpBatch } from "@canvas-harness/core"
import { createPageViewTransition } from "../harness/canvas/page-view-transition"
import { createPageTransitionEditor } from "../harness/canvas/text-editor-adapter"
import { readConfirmedRecordVersion } from "../view-data/confirmed-board"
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
  async function mountActiveTextarea(input: string) {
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
    const transition = createPageViewTransition(id => readConfirmedRecordVersion(store, id))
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
    expect(store.getNode(id)?.content).toBe("10:00")
    act(() => store.beginEdit(id))
    const textarea = container.querySelector("textarea")
    expect(textarea).not.toBeNull()
    if (!textarea) throw new Error("real Canvas EditorMount did not mount")
    expect(textarea.value).toBe("10:00")
    act(() => {
      textarea.value = input
      textarea.dispatchEvent(new Event("input", { bubbles: true }))
    })
    expect(changeBatches).toEqual([])
    expect(store.getInteractionState()).toMatchObject({ mode: "editing", editingTarget: { id } })
    expect(await outbox.list(scope)).toEqual([])
    expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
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
