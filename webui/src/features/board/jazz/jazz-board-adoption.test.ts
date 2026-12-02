import { describe, expect, it, vi } from "vitest"
import type { BoardContent } from "@/features/board/model"
import { adoptCapturedJazzBoard, jazzAdoptionPayload, reconcileCapturedJazzBoardTail, type JazzBoardAdoptionDependencies, type JazzAdoptionCommand, type JazzAdoptionReconcileJournal, type JazzBoardReconcileDependencies } from "./jazz-board-adoption"

const board = (nodes: BoardContent["nodes"] = [], edges: BoardContent["edges"] = []): BoardContent => ({
  schemaVersion: 1 as BoardContent["schemaVersion"], nodes, edges, groups: [],
})

function node(id: string, patch: Record<string, unknown> = {}) {
  return {
    id, type: "rectangle", x: 1, y: 2, w: 100, h: 80, z: 0, angle: 0,
    content: "body", style: {}, groups: [],
    data: { noteType: "note", styleType: "rectangle", version: 3, graphUid: "old", properties: {}, ...patch },
  } as unknown as BoardContent["nodes"][number]
}

const makeDeps = (overrides: Partial<JazzBoardAdoptionDependencies> = {}) => {
  let local = { content: board([node("node-a")]), seq: 4 }
  const command: JazzAdoptionCommand = {
    boardId: "board-id", actorId: "actor-id", title: "Board", requestId: "request-1", capturedSeq: 4,
    entities: jazzAdoptionPayload(local.content, "board-id"),
  }
  let saved: import("./jazz-board-adoption").JazzAdoptionJournal | undefined
  const deps: JazzBoardAdoptionDependencies = {
    boardId: "board-id", actorId: "actor-id", title: "Board",
    hasExclusiveWriterFence: () => true,
    withWriterFence: async run => run(),
    flushPersistence: async () => {},
    capture: async () => local,
    current: async () => local,
    requestId: () => "request-1",
    loadJournal: async () => saved,
    saveJournal: async value => { saved = value },
    send: async request => {
      expect(request.requestId).toBe(command.requestId)
      return { boardId: "board-id", adopted: true, capturedSeq: request.capturedSeq, entityCount: request.entities.length }
    },
    confirmRegistryFlip: vi.fn(async () => {}),
    ...overrides,
  }
  return { deps, command, getLocal: () => local, setLocal: (next: typeof local) => { local = next }, getJournal: () => saved }
}

describe("Jazz board adoption", () => {
  it("converts every node and edge with original IDs and forced board identity", () => {
    const source = board([node("node-a"), node("node-b")], [{
      id: "edge-a", source: { nodeId: "node-a", localOffset: { x: 0, y: 0 } },
      target: { nodeId: "node-b", localOffset: { x: 1, y: 1 } }, groups: [], style: {},
    } as unknown as BoardContent["edges"][number]])
    const entities = jazzAdoptionPayload(source, "canonical-board")
    expect(entities.map(entity => entity.payload.id)).toEqual(["node-a", "node-b", "edge-a"])
    expect(entities.every(entity => entity.payload.graphUid === "canonical-board")).toBe(true)
  })

  it("requires exact matching root document metadata and captured chunks",()=>{
    const title="fixture.md",document=node("doc",{noteType:"document",label:{markdown:title},properties:{status:{type:"keyword",value:"completed"}}})
    const sidecar={id:"doc",title,pages:1 as const,chunks:[{index:0,text:"Known passage"}]}
    expect(jazzAdoptionPayload(board([document]),"board-id",[sidecar])[0].payload.type).toBe("document")
    expect(()=>jazzAdoptionPayload(board([document]),"board-id")).toThrow(/do not match/)
    expect(()=>jazzAdoptionPayload(board([]),"board-id",[sidecar])).toThrow(/no matching/)
    expect(()=>jazzAdoptionPayload(board([document]),"board-id",[{...sidecar,title:"wrong.md"}])).toThrow(/do not match/)
  })

  it("serializes exactly one canonical root PNG sidecar and preserves identity",async()=>{
    const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,1,2,3])
    const base64=btoa(String.fromCharCode(...bytes))
    const source=node("image-node",{noteType:"note",styleType:"image",properties:{imageUrl:{type:"image",image:{url:`data:image/png;base64,${base64}`}}}})
    source.type="image"
    const capture=board([source])
    const {adoptCapturedJazzBoard}=await import("./jazz-board-adoption")
    const {deps,getJournal}=makeDeps({
      capture:async()=>({content:capture,seq:4}),current:async()=>({content:capture,seq:4}),
      send:async command=>({boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length}),
    })
    expect(await adoptCapturedJazzBoard(deps)).toMatchObject({status:"adopted"})
    const frozen=getJournal()?.command
    expect(frozen?.entities[0]?.payload.id).toBe("image-node")
    expect(frozen?.image).toMatchObject({entityId:"image-node",mime:"image/png",base64})
    expect((frozen?.entities[0]?.payload.properties as {imageUrl:{image:{url:string}}}).imageUrl.image.url)
      .toBe(`/patchboard-private/api/assets?board_id=board-id&asset_id=${frozen?.image?.assetId}`)
    expect((source.data as unknown as {properties:{imageUrl:{image:{url:string}}}}).properties.imageUrl.image.url).toBe(`data:image/png;base64,${base64}`)
  })

  it("requires a genuine exclusive writer fence", async () => {
    const { deps } = makeDeps({ hasExclusiveWriterFence: () => false })
    expect(await adoptCapturedJazzBoard(deps)).toMatchObject({ status: "blocked", reason: "fence-unavailable" })
  })

  it("flushes before final capture so edits made while waiting are included", async () => {
    const { deps, setLocal } = makeDeps()
    deps.flushPersistence = async () => { setLocal({ content: board([node("node-a"), node("node-b")]), seq: 5 }) }
    const outcome = await adoptCapturedJazzBoard(deps)
    expect(outcome).toMatchObject({ status: "adopted", receipt: { capturedSeq: 5, entityCount: 2 } })
  })

  it("retries the frozen pending command after a lost response", async () => {
    const { deps, getJournal, command } = makeDeps()
    let attempts = 0
    deps.send = async () => {
      attempts++
      if (attempts === 1) throw new Error("response lost")
      return { boardId: command.boardId, adopted: true, capturedSeq: command.capturedSeq, entityCount: command.entities.length }
    }
    expect((await adoptCapturedJazzBoard(deps)).status).toBe("failed")
    const pending = getJournal()
    expect(pending?.state).toBe("pending")
    expect((await adoptCapturedJazzBoard(deps)).status).toBe("adopted")
    expect(getJournal()?.command).toEqual(pending?.command)
  })

  it("blocks registry flip when a newer local tail exists", async () => {
    const { deps, setLocal } = makeDeps()
    deps.send = async request => {
      setLocal({ content: board([node("node-a"), node("late-edit")]), seq: request.capturedSeq + 1 })
      return { boardId: "board-id", adopted: true, capturedSeq: request.capturedSeq, entityCount: request.entities.length }
    }
    expect(await adoptCapturedJazzBoard(deps)).toMatchObject({ status: "blocked", reason: "newer-local-edits" })
    expect(deps.confirmRegistryFlip).not.toHaveBeenCalled()
    expect(deps.loadJournal && (await deps.loadJournal())?.state).toBe("pending")
  })

  it("retains the local board and pending command when sending fails", async () => {
    const { deps, getJournal } = makeDeps({ send: async () => { throw new Error("offline") } })
    expect((await adoptCapturedJazzBoard(deps)).status).toBe("failed")
    expect(getJournal()?.state).toBe("pending")
    expect(deps.confirmRegistryFlip).not.toHaveBeenCalled()
  })

  it("journals an immutable reconcile command before sending and retries it exactly", async () => {
    const { deps, command, setLocal } = makeDeps()
    setLocal({content:board([node("node-a"),node("late-edit")]),seq:6})
    let journal: JazzAdoptionReconcileJournal | undefined
    let attempts = 0
    const reconcileDeps: JazzBoardReconcileDependencies = {
      ...deps, initial: command, previousCapturedSeq: command.capturedSeq,
      previous: command.entities.map(entity => ({...entity, version: 1,payload:{...entity.payload,version:1}})),
      loadReconcileJournal: async () => journal,
      saveReconcileJournal: async value => { journal = value },
      sendReconcile: async request => {
        expect(journal?.command).toEqual(request)
        attempts++
        if (attempts === 1) throw new Error("response lost")
        return { receiptId: "receipt", capturedSeq: request.capturedSeq, replayed: true,snapshotHash:"a".repeat(64) }
      },
    }
    expect((await reconcileCapturedJazzBoardTail(reconcileDeps)).status).toBe("failed")
    const pending = structuredClone(journal?.command)
    expect(journal?.state).toBe("pending")
    expect((await reconcileCapturedJazzBoardTail(reconcileDeps)).status).toBe("reconciled")
    expect(journal?.command).toEqual(pending)
    expect(journal?.state).toBe("confirmed")
    expect(deps.confirmRegistryFlip).not.toHaveBeenCalled()
  })
})
