import { describe, expect, it, vi } from "vitest"
import type { BoardContent } from "@/features/board/model"
import { folderNestedAdoptionTailId, folderNestedAdoptionTailIds } from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"
import { adoptionCommandImages, assertAdoptionSnapshotSize, serializeCapturedImages, adoptCapturedJazzBoard, jazzAdoptionPayload, validateProtectedAdoptionTail, reconcileCapturedJazzBoardTail, type JazzBoardAdoptionDependencies, type JazzAdoptionCommand, type JazzAdoptionReconcileJournal, type JazzBoardReconcileDependencies } from "./jazz-board-adoption"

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

const imageNode=(id:string,mime:string,base64:string)=>{
    const item=node(id,{noteType:"note",styleType:"image",properties:{imageUrl:{type:"image",image:{url:"data:"+mime+";base64,"+base64}}}})
    item.type="image"
    return item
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

  it("adopts mixed documents and images with canonical asset URLs and preserved IDs",async()=>{
    const title="Mixed research.md",doc=node("doc-id",{noteType:"document",label:{markdown:title},properties:{status:{type:"keyword",value:"completed"}}})
    const document={id:"doc-id",title,pages:1 as const,chunks:[{index:0,text:"The mixed quasar passage remains reproducible."}]}
    const png=imageNode("z-png","image/png","iVBORw0KGgo="),jpeg=imageNode("a-jpeg","image/jpeg","/9j/AQID")
    const content=board([doc,png,jpeg])
    const {deps,getJournal}=makeDeps({capture:async()=>({content,seq:4,documents:[document]}),current:async()=>({content,seq:4,documents:[document]}),send:async command=>({boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length})})
    expect(await adoptCapturedJazzBoard(deps)).toMatchObject({status:"adopted"})
    const command=getJournal()?.command
    expect(command?.entities.map(row=>row.payload.id)).toEqual(["doc-id","z-png","a-jpeg"])
    expect(command?.documents).toEqual([document])
    expect(command?.images?.map(image=>image.entityId)).toEqual(["a-jpeg","z-png"])
    for(const image of command?.images??[]){
      const payload=command?.entities.find(row=>row.payload.id===image.entityId)?.payload
      expect((payload?.properties as {imageUrl:{image:{url:string}}}).imageUrl.image.url).toBe(`/patchboard-private/api/assets?board_id=board-id&asset_id=${image.assetId}`)
    }
  })

  it("keeps legacy size shapes and allows mixed size shape",()=>{
    const entities=jazzAdoptionPayload(board([node("a")]),"board-id")
    expect(()=>assertAdoptionSnapshotSize(entities)).not.toThrow()
    expect(()=>assertAdoptionSnapshotSize(entities,[],[{entityId:"a",mime:"image/png",base64:"x",sha256:"x",assetId:"x"}],true)).not.toThrow()
    expect(()=>assertAdoptionSnapshotSize(entities,[{id:"doc",title:"d",pages:1,chunks:[{index:0,text:"x"}]}],[{entityId:"a",mime:"image/png",base64:"x",sha256:"x",assetId:"x"}],true)).toThrow(/legacy image/)
  })

  it("preserves mixed pending journal exactly across a structured clone without recapture",async()=>{
    const title="Mixed research.md",doc=node("doc-id",{noteType:"document",label:{markdown:title},properties:{status:{type:"keyword",value:"completed"}}})
    const document={id:"doc-id",title,pages:1 as const,chunks:[{index:0,text:"The mixed quasar passage remains reproducible."}]}
    const content=board([doc,imageNode("img","image/png","iVBORw0KGgo="),imageNode("jpg","image/jpeg","/9j/AQID")]),shared={content,seq:4,documents:[document]}
    let persisted: import("./jazz-board-adoption").JazzAdoptionJournal|undefined
    const first=makeDeps({capture:async()=>shared,current:async()=>shared,loadJournal:async()=>persisted,saveJournal:async value=>{persisted=structuredClone(value)},send:async()=>{throw new Error("lost")}})
    expect((await adoptCapturedJazzBoard(first.deps)).status).toBe("failed")
    const original=structuredClone(persisted?.command)
    const requestId=vi.fn(()=>"must-not-generate")
    const second=makeDeps({requestId,capture:async()=>{throw new Error("must not recapture")},current:async()=>shared,loadJournal:async()=>structuredClone(persisted),saveJournal:async value=>{persisted=structuredClone(value)},send:async command=>{
      expect(command).toEqual(original)
      return {boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length}
    }})
    expect((await adoptCapturedJazzBoard(second.deps)).status).toBe("adopted")
    expect(persisted?.command).toEqual(original)
    expect(requestId).not.toHaveBeenCalled()
  })

  it("blocks registry flip when a mixed document or image changes",async()=>{
    const title="Mixed research.md",document={id:"doc-id",title,pages:1 as const,chunks:[{index:0,text:"before"}]}
    const doc=node("doc-id",{noteType:"document",label:{markdown:title},properties:{status:{type:"keyword",value:"completed"}}})
    const content=board([doc,imageNode("img","image/png","iVBORw0KGgo=")])
    for(const latest of [{content,seq:4,documents:[{...document,chunks:[{index:0,text:"after"}]}]},{content:board([doc,imageNode("img","image/png","iVBORw0KGgE=")]),seq:4,documents:[document]}]){
      const {deps}=makeDeps({capture:async()=>({content,seq:4,documents:[document]}),current:async()=>latest,send:async command=>({boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length})})
      expect(await adoptCapturedJazzBoard(deps)).toMatchObject({status:"blocked",reason:"newer-local-edits"})
      expect(deps.confirmRegistryFlip).not.toHaveBeenCalled()
    }
  })

  it("rejects mixed aggregate overflow before journaling or sending",async()=>{
    const base64=btoa(String.fromCharCode(137,80,78,71,13,10,26,10)+"\0".repeat(900_000-8))
    const documents=Array.from({length:3},(_,i)=>({id:"doc-"+i,title:"large-"+i+".md",pages:1 as const,chunks:Array.from({length:260},(_,index)=>({index,text:"x".repeat(1352)}))}))
    const docs=documents.map(doc=>node(doc.id,{noteType:"document",label:{markdown:doc.title},properties:{status:{type:"keyword",value:"completed"}}}))
    const content=board([...docs,imageNode("img","image/png",base64)])
    const images=await serializeCapturedImages(content,"board-id")
    const entities=jazzAdoptionPayload(content,"board-id",documents,images)
    expect(()=>assertAdoptionSnapshotSize(entities.filter(row=>row.payload.type==="document"),documents)).not.toThrow()
    expect(()=>assertAdoptionSnapshotSize(entities.filter(row=>row.payload.type==="note"),[],images)).not.toThrow()
    expect(()=>assertAdoptionSnapshotSize(entities,documents,images)).toThrow(/exceeds the supported sync size/)
    const {deps,getJournal}=makeDeps({capture:async()=>({content,seq:4,documents}),send:vi.fn()})
    const result=await adoptCapturedJazzBoard(deps)
    expect(result).toMatchObject({status:"failed",error:expect.objectContaining({message:expect.stringMatching(/exceeds the supported sync size/)})})
    expect(getJournal()).toBeUndefined()
    expect(deps.send).not.toHaveBeenCalled()
  })

  it("serializes multi-image PNG and JPEG sidecars in raw ID order and preserves identity",async()=>{
    const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,1,2,3])
    const base64=btoa(String.fromCharCode(...bytes))
    const jpegBytes=Uint8Array.from([255,216,255,1,2,3]),jpegBase64=btoa(String.fromCharCode(...jpegBytes))
    const makeImage=(id:string,mime:string,data:string)=>{const item=node(id,{noteType:"note",styleType:"image",properties:{imageUrl:{type:"image",image:{url:`data:${mime};base64,${data}`}}}});item.type="image";return item}
    const png=makeImage("22222222222222222222222222222222","image/png",base64),jpeg=makeImage("11111111111111111111111111111111","image/jpeg",jpegBase64)
    const capture=board([png,jpeg])
    const {adoptCapturedJazzBoard}=await import("./jazz-board-adoption")
    const {deps,getJournal}=makeDeps({
      capture:async()=>({content:capture,seq:4}),current:async()=>({content:capture,seq:4}),
      send:async command=>({boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length}),
    })
    expect(await adoptCapturedJazzBoard(deps)).toMatchObject({status:"adopted"})
    const frozen=getJournal()?.command
    expect(frozen?.entities.map(row=>row.payload.id)).toEqual(["22222222222222222222222222222222","11111111111111111111111111111111"])
    expect(frozen?.images?.map(image=>image.entityId)).toEqual(["11111111111111111111111111111111","22222222222222222222222222222222"])
    expect(frozen?.images?.map(image=>image.mime)).toEqual(["image/jpeg","image/png"])
    expect((png.data as unknown as {properties:{imageUrl:{image:{url:string}}}}).properties.imageUrl.image.url).toBe(`data:image/png;base64,${base64}`)
    expect((jpeg.data as unknown as {properties:{imageUrl:{image:{url:string}}}}).properties.imageUrl.image.url).toBe(`data:image/jpeg;base64,${jpegBase64}`)
  })

  it("deduplicates asset IDs for identical image bytes and MIME",async()=>{
    const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,1]),base64=btoa(String.fromCharCode(...bytes))
    const make=(id:string)=>{const item=node(id,{noteType:"note",styleType:"image",properties:{imageUrl:{type:"image",image:{url:`data:image/png;base64,${base64}`}}}});item.type="image";return item}
    const content=board([make("b"),make("a")])
    const sidecars=await (await import("./jazz-board-adoption")).serializeCapturedImages(content,"board-id")
    expect(sidecars[0]?.assetId).toBe(sidecars[1]?.assetId)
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



  it("replays a structured-cloned persisted multi-image journal without recapturing",async()=>{
    const shared={content:board([imageNode("b","image/png","iVBORw0KGgo="),imageNode("a","image/jpeg","/9j/AQID")]),seq:4}
    let persisted: import("./jazz-board-adoption").JazzAdoptionJournal|undefined
    const first=makeDeps({capture:async()=>shared,current:async()=>shared,loadJournal:async()=>persisted,saveJournal:async value=>{persisted=structuredClone(value)},send:async()=>{throw new Error("lost")}})
    expect((await adoptCapturedJazzBoard(first.deps)).status).toBe("failed")
    const original=structuredClone(persisted?.command)
    expect(original?.images?.map(image=>[image.entityId,image.mime])).toEqual([["a","image/jpeg"],["b","image/png"]])
    const requestId=vi.fn(()=>"must-not-generate")
    const second=makeDeps({requestId,capture:async()=>{throw new Error("must not recapture")},current:async()=>shared,loadJournal:async()=>structuredClone(persisted),saveJournal:async value=>{persisted=structuredClone(value)},send:async command=>{
      expect(command).toEqual(original)
      return {boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length}
    }})
    expect((await adoptCapturedJazzBoard(second.deps)).status).toBe("adopted")
    expect(persisted?.state).toBe("confirmed")
    expect(persisted?.command).toEqual(original)
    expect(requestId).not.toHaveBeenCalled()
  })

  it("replays a legacy single-image command without transforming it",async()=>{
    const content=board([imageNode("image-node","image/png","iVBORw0KGgo=")])
    const legacy=(await serializeCapturedImages(content,"board-id"))[0]!
    const entities=jazzAdoptionPayload(content,"board-id",[],[legacy])
    const legacyCommand:JazzAdoptionCommand={boardId:"board-id",actorId:"actor-id",title:"Board",requestId:"old-request",capturedSeq:4,entities,image:legacy}
    let sent: JazzAdoptionCommand|undefined
    const {deps}=makeDeps({capture:async()=>{throw new Error("must not recapture")},current:async()=>({content,seq:4}),loadJournal:async()=>({command:legacyCommand,contentFingerprint:JSON.stringify(content),state:"pending"}),send:async command=>{sent=structuredClone(command);return {boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length}}})
    expect(adoptionCommandImages(legacyCommand)).toEqual([legacy])
    expect((await adoptCapturedJazzBoard(deps)).status).toBe("adopted")
    expect(sent).toEqual(legacyCommand)
  })

  it("rejects malformed or oversized multi-image captures before journaling or sending",async()=>{
    const valid=imageNode("a","image/png","iVBORw0KGgo=")
    const malformed=imageNode("b","image/jpeg","not-base64!")
    const oversized=imageNode("b","image/png","A".repeat(2*1024*1024))
    for(const content of [board([valid,malformed]),board([valid,oversized])]){
      const {deps,getJournal}=makeDeps({capture:async()=>({content,seq:4}),send:vi.fn()})
      expect((await adoptCapturedJazzBoard(deps)).status).toBe("failed")
      expect(getJournal()).toBeUndefined()
      expect(deps.send).not.toHaveBeenCalled()
    }
  })

  it("blocks registry flip when a second image changes after confirmation",async()=>{
    const make=(id:string,last:number)=>imageNode(id,"image/png",btoa(String.fromCharCode(137,80,78,71,13,10,26,10,last)))
    const before=board([make("a",1),make("b",2)]),after=board([make("a",1),make("b",3)])
    const {deps}=makeDeps({capture:async()=>({content:before,seq:4}),current:async()=>({content:after,seq:4}),send:async command=>({boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length})})
    expect(await adoptCapturedJazzBoard(deps)).toMatchObject({status:"blocked",reason:"newer-local-edits"})
    expect(deps.confirmRegistryFlip).not.toHaveBeenCalled()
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

  it("replays a frozen mixed asset tail after a lost response without recapturing", async () => {
    const mixed=await mixedTailFixture()
    let journal:JazzAdoptionReconcileJournal|undefined
    const first=mixed.reconcile({
      capture:async()=>mixed.tail,
      loadReconcileJournal:async()=>journal,
      saveReconcileJournal:async value=>{journal=structuredClone(value)},
      sendReconcile:async()=>{throw new Error("response lost")},
    })
    expect((await reconcileCapturedJazzBoardTail(first)).status).toBe("failed")
    const frozen=structuredClone(journal?.command)
    const second=mixed.reconcile({
      capture:async()=>{throw new Error("must not recapture")},
      loadReconcileJournal:async()=>structuredClone(journal),
      saveReconcileJournal:async value=>{journal=structuredClone(value)},
      sendReconcile:async command=>{
        expect(command).toEqual(frozen)
        return {receiptId:"receipt",capturedSeq:command.capturedSeq,replayed:true,snapshotHash:"a".repeat(64)}
      },
    })
    expect((await reconcileCapturedJazzBoardTail(second)).status).toBe("reconciled")
    expect(journal?.command).toEqual(frozen)
    expect(journal?.state).toBe("confirmed")
    expect(frozen?.entities.filter(row=>["note-a","note-b","note-c"].includes(String(row.payload.id))).map(row=>[row.payload.id,(row.payload.content as {markdown:string}).markdown])).toEqual([
      ["note-a","After mixed tail"],["note-b","After second mixed tail"],["note-c","Unchanged mixed tail"],
    ])
    expect(frozen?.entities.map(row=>row.payload.id)).toEqual(mixed.initial.entities.map(row=>row.payload.id))
    const bodyIds=new Set(["note-a","note-b","note-c"])
    expect(frozen?.entities.filter(row=>!bodyIds.has(String(row.payload.id)))).toEqual(mixed.initial.entities.filter(row=>!bodyIds.has(String(row.payload.id))))
    expect(frozen?.initial).toEqual(mixed.initial)
    expect(frozen?.previous).toEqual(mixed.previous)
    expect(frozen?.capturedSeq).toBe(6)
    expect(frozen?.previousCapturedSeq).toBe(4)
    expect(frozen?.requestId).toBe("frozen-request")
  })

  it("accepts one changed ordinary body in a mixed asset tail",async()=>{
    const mixed=await mixedTailFixture({secondBody:"Before second mixed tail"})
    expect(()=>validateProtectedAdoptionTail(mixed.initial,mixed.previous,mixed.tailEntities)).not.toThrow()
  })

  it("rejects protected, metadata, multi-body, and entity-set changes in an asset-bearing tail", async () => {
    const mixed=await mixedTailFixture()
    const variants: Array<Array<{kind:"node"|"link";payload:Record<string,unknown>}>>=[]
    const change=(id:string,fn:(payload:Record<string,unknown>)=>void)=>{
      const rows=structuredClone(mixed.tailEntities) as Array<{kind:"node"|"link";payload:Record<string,unknown>}>
      fn(rows.find(row=>row.payload.id===id)!.payload)
      variants.push(rows)
    }
    change("doc-id",payload=>{payload.label={markdown:"Changed title"}})
    change("z-png",payload=>{payload.properties={imageUrl:{type:"image",image:{url:"/changed"}}}})
    change("doc-id",payload=>{payload.content={markdown:"Changed document body"}})
    change("note-a",payload=>{payload.style={type:"ellipse"}})
    {
      const rows=structuredClone(mixed.tailEntities) as Array<{kind:"node"|"link";payload:Record<string,unknown>}>
      const note=rows.find(row=>row.payload.id==="note-a")!
      note.payload.content={markdown:"After mixed tail"}
      rows.find(row=>row.payload.id==="note-b")!.payload.content={markdown:"After second mixed tail"}
      rows.find(row=>row.payload.id==="note-c")!.payload.content={markdown:"Third body changed"}
      variants.push(rows)
    }
    variants.push(mixed.tailEntities.filter(row=>row.payload.id!=="doc-id"))
    variants.push([...structuredClone(mixed.tailEntities),{kind:"node",payload:{id:"extra",type:"note",parentId:null,style:{type:"rectangle"},content:{markdown:"extra"}}}])

    for(const entities of variants)
      expect(()=>validateProtectedAdoptionTail(mixed.initial,mixed.previous,entities as JazzAdoptionCommand["entities"])).toThrow()
    for(const capture of [
      {...mixed.tail,documents:mixed.tail.documents.map(doc=>({...doc,chunks:[{index:0,text:"Changed passage"}]}))},
      {...mixed.tail,content:{...mixed.tail.content,nodes:mixed.tail.content.nodes.map(item=>item.id==="z-png"?imageNode("z-png","image/png","iVBORw0KGgE="):item)}},
      {...mixed.tail,content:{...mixed.tail.content,nodes:mixed.tail.content.nodes.map(item=>item.id==="note-b"?{...item,content:"file://private"}:item)}},
      {...mixed.tail,content:{...mixed.tail.content,nodes:mixed.tail.content.nodes.map(item=>item.id==="note-b"?{...item,content:"x".repeat(16001)}:item)}},
      {...mixed.tail,content:{...mixed.tail.content,nodes:mixed.tail.content.nodes.map(item=>item.id==="note-b"?{...item,x:999}:item)}},
    ]){
      const save=vi.fn(),send=vi.fn()
      const result=await reconcileCapturedJazzBoardTail(mixed.reconcile({capture:async()=>capture,saveReconcileJournal:save,sendReconcile:send}))
      expect(result.status).toBe("failed")
      expect(save).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled()
    }
  })

  it("rejects stale previous version or changed journal baseline before sending", async () => {
    const mixed=await mixedTailFixture()
    for(const stale of [
      mixed.previous.map((row,index)=>index===0?{...row,version:2}:row),
      mixed.previous.map((row,index)=>index===0?{...row,payload:{...row.payload,version:2}}:row),
    ]){
      const pending:JazzAdoptionReconcileJournal={state:"pending",command:{initial:mixed.initial,previousCapturedSeq:4,previous:stale,capturedSeq:6,requestId:"frozen-request",entities:mixed.tailEntities}}
      const deps=mixed.reconcile({loadReconcileJournal:async()=>pending,sendReconcile:vi.fn()})
      expect((await reconcileCapturedJazzBoardTail(deps)).status).toBe("failed")
      expect(deps.sendReconcile).not.toHaveBeenCalled()
    }
  })
})

/** Build the shared seq-4 mixed snapshot and its two-body seq-6 tail. */
async function mixedTailFixture(options:{secondBody?:string}={}){
  const title="Mixed research.md"
  const document={id:"doc-id",title,pages:1 as const,chunks:[{index:0,text:"The mixed quasar passage remains reproducible."}]}
  const note=node("note-a");note.content="Before mixed tail"
  const second=node("note-b")
  second.content="Before second mixed tail"
  const third=node("note-c");third.content="Unchanged mixed tail"
  const doc=node("doc-id",{noteType:"document",label:{markdown:title},properties:{status:{type:"keyword",value:"completed"}}})
  const png=imageNode("z-png","image/png","iVBORw0KGgo="),jpeg=imageNode("a-jpeg","image/jpeg","/9j/AQID")
  const initialContent=board([note,second,third,doc,png,jpeg])
  const images=await serializeCapturedImages(initialContent,"board-id")
  const initial:JazzAdoptionCommand={boardId:"board-id",actorId:"actor-id",title:"Board",requestId:"mixed-initial",capturedSeq:4,
    entities:jazzAdoptionPayload(initialContent,"board-id",[document],images),documents:[document],images}
  const previous=initial.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
  const tailNote=node("note-a");tailNote.content="After mixed tail"
  const tailSecond=node("note-b");tailSecond.content=options.secondBody??"After second mixed tail"
  const tailThird=node("note-c");tailThird.content="Unchanged mixed tail"
  const tailContent=board([tailNote,tailSecond,tailThird,doc,png,jpeg])
  const tailImages=await serializeCapturedImages(tailContent,"board-id")
  const tailEntities=jazzAdoptionPayload(tailContent,"board-id",[document],tailImages)
  const tail={content:tailContent,seq:6,documents:[document]}
  const reconcile=(overrides:Partial<JazzBoardReconcileDependencies>={}):JazzBoardReconcileDependencies=>({
    boardId:"board-id",actorId:"actor-id",hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:async()=>{},
    capture:async()=>tail,requestId:()=>"frozen-request",initial,previousCapturedSeq:4,previous,
    loadReconcileJournal:async()=>undefined,saveReconcileJournal:async()=>{},
    sendReconcile:async command=>({receiptId:"receipt",capturedSeq:command.capturedSeq,replayed:false,snapshotHash:"a".repeat(64)}),...overrides,
  })
  return {initial,previous,tail,tailEntities,reconcile}
}


describe("folder-nested adoption tail",()=>{
  it("admits only a frozen existing child body edit and replays its exact journal",async()=>{
    const folder=node("folder-id",{styleType:"folder"});folder.type="folder"
    const child=node("child-id",{parentId:"folder-id"});child.content="Before nested edit"
    const initial:JazzAdoptionCommand={boardId:"board-id",actorId:"actor-id",title:"Nested",requestId:"nested-initial",capturedSeq:4,
      entities:jazzAdoptionPayload(board([folder,child]),"board-id")}
    const previous=initial.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    const edited={...child,content:"After nested edit"}
    const tail={content:board([folder,edited]),seq:5}
    const desired=jazzAdoptionPayload(tail.content,"board-id")
    expect(()=>validateProtectedAdoptionTail(initial,previous,desired)).not.toThrow()
    const variants=[
      desired.map(row=>row.payload.id==="folder-id"?{...row,payload:{...row.payload,label:{markdown:"Changed"}}}:row),
      desired.map(row=>row.payload.id==="child-id"?{...row,payload:{...row.payload,parentId:null}}:row),
      desired.map(row=>row.payload.id==="child-id"?{...row,payload:{...row.payload,content:{markdown:"file://missing"}}}:row),
      desired.slice(0,1),
      [...desired,...jazzAdoptionPayload(board([node("extra")]),"board-id")],
    ]
    for(const entities of variants)expect(()=>validateProtectedAdoptionTail(initial,previous,entities)).toThrow()
    let saved:JazzAdoptionReconcileJournal|undefined
    const sent:unknown[]=[]
    const deps:JazzBoardReconcileDependencies={boardId:"board-id",actorId:"actor-id",hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:async()=>{},
      capture:async()=>tail,initial,previous,previousCapturedSeq:4,requestId:()=>"nested-tail",
      loadReconcileJournal:async()=>saved,saveReconcileJournal:async journal=>{saved=structuredClone(journal)},
      sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw new Error("response lost");return {receiptId:"nested-receipt",capturedSeq:5,replayed:true,snapshotHash:"a".repeat(64)}}}
    expect((await reconcileCapturedJazzBoardTail(deps)).status).toBe("failed")
    expect(saved?.state).toBe("pending")
    const capture=vi.fn(async()=>{throw new Error("must replay frozen journal")})
    expect((await reconcileCapturedJazzBoardTail({...deps,capture})).status).toBe("reconciled")
    expect(capture).not.toHaveBeenCalled();expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1])
    expect(saved?.state).toBe("confirmed")
  })
})

describe("bounded two-folder structural promotion",()=>{
  it("admits a parent-only move, freezes the journal and replays after lost response",async()=>{
    const a=node("folder-a",{styleType:"folder"});a.type="folder"
    const b=node("folder-b",{styleType:"folder"});b.type="folder"
    const child=node("child",{parentId:"folder-a"});child.content="Local body stays"
    const entities=jazzAdoptionPayload(board([a,b,child]),"board-id")
    const previous: JazzBoardReconcileDependencies["previous"] = entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    expect(folderNestedAdoptionTailId(entities,previous,entities,true)).toBe("child")
    const moved=node("child",{parentId:"folder-b"});moved.content=child.content
    const savedLocal=structuredClone({content:board([a,b,moved]),seq:5})
    const desired=jazzAdoptionPayload(savedLocal.content,"board-id")
    const initial:JazzAdoptionCommand={boardId:"board-id",actorId:"actor-id",title:"Two folders",requestId:"initial",capturedSeq:4,entities}
    expect(()=>validateProtectedAdoptionTail(initial,previous,desired)).not.toThrow()
    expect(folderNestedAdoptionTailId(entities,previous,desired)).toBe("child")
    const bad=(id:string,patch:Record<string,unknown>)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
    for(const variant of [bad("child",{parentId:null}),bad("child",{parentId:"foreign"}),bad("child",{content:{markdown:"Changed body",other:"unrelated metadata"}}),
      bad("folder-b",{label:{markdown:"Changed folder"}}),desired.slice(0,2),[desired[0],desired[0],desired[2]]])
      expect(()=>validateProtectedAdoptionTail(initial,previous,variant as JazzAdoptionCommand["entities"])).toThrow()
    let saved:JazzAdoptionReconcileJournal|undefined
    const sent:JazzAdoptionReconcileJournal["command"][]=[]
    const deps:JazzBoardReconcileDependencies={boardId:"board-id",actorId:"actor-id",
      hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:async()=>{},
      capture:async()=>structuredClone(savedLocal),initial,previous,previousCapturedSeq:4,requestId:()=>"move-tail",
      loadReconcileJournal:async()=>saved,saveReconcileJournal:async value=>{saved=structuredClone(value)},
      sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw new Error("lost response");return {receiptId:"move-receipt",capturedSeq:5,replayed:true,snapshotHash:"a".repeat(64)}}}
    expect((await reconcileCapturedJazzBoardTail(deps)).status).toBe("failed")
    expect(saved?.state).toBe("pending")
    const capture=vi.fn(async()=>{throw new Error("must replay frozen journal")})
    expect((await reconcileCapturedJazzBoardTail({...deps,capture})).status).toBe("reconciled")
    expect(capture).not.toHaveBeenCalled();expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1])
    expect(saved?.state).toBe("confirmed")
    expect(jazzAdoptionPayload(savedLocal.content,"board-id")).toEqual(desired)
    expect(desired.filter(row=>row.payload.id==="child")).toHaveLength(1)
    expect(desired.find(row=>row.payload.id==="child")?.payload.parentId).toBe("folder-b")
    expect(previous.find(row=>row.payload.id==="child")?.payload.parentId).toBe("folder-a")
  })
})

describe("bounded one-folder two-child promotion",()=>{
  it("admits both existing bodies only and replays the immutable journal",async()=>{
    const folder=node("folder",{styleType:"folder"});folder.type="folder"
    const a=node("a",{parentId:"folder"});a.content="First before"
    const b=node("b",{parentId:"folder"});b.content="Second before"
    const entities=jazzAdoptionPayload(board([folder,a,b]),"board-id")
    const previous:JazzBoardReconcileDependencies["previous"]=entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    expect(folderNestedAdoptionTailIds(entities,previous,entities,true)).toEqual(["a","b"])
    const tail={content:board([folder,{...a,content:"First after"},{...b,content:"Second after"}]),seq:5}
    const desired=jazzAdoptionPayload(tail.content,"board-id")
    const initial:JazzAdoptionCommand={boardId:"board-id",actorId:"actor-id",title:"Two children",requestId:"initial",capturedSeq:4,entities}
    expect(folderNestedAdoptionTailIds(entities,previous,desired)).toEqual(["a","b"])
    expect(()=>validateProtectedAdoptionTail(initial,previous,desired)).not.toThrow()
    const bad=(id:string,patch:Record<string,unknown>)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
    for(const variant of [bad("b",{parentId:null}),bad("folder",{label:{markdown:"changed"}}),bad("a",{content:{markdown:"file://missing"}}),desired.slice(0,2),[desired[0],desired[1],desired[1]]])
      expect(()=>validateProtectedAdoptionTail(initial,previous,variant as JazzAdoptionCommand["entities"])).toThrow()
    let saved:JazzAdoptionReconcileJournal|undefined
    const sent:JazzAdoptionReconcileJournal["command"][]=[]
    const deps:JazzBoardReconcileDependencies={boardId:"board-id",actorId:"actor-id",hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:async()=>{},
      capture:async()=>tail,initial,previous,previousCapturedSeq:4,requestId:()=>"two-child-tail",
      loadReconcileJournal:async()=>saved,saveReconcileJournal:async value=>{saved=structuredClone(value)},
      sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw new Error("response lost");return {receiptId:"two-child-receipt",capturedSeq:5,replayed:true,snapshotHash:"a".repeat(64)}}}
    expect((await reconcileCapturedJazzBoardTail(deps)).status).toBe("failed")
    expect(saved?.state).toBe("pending")
    const capture=vi.fn(async()=>{throw new Error("must replay frozen journal")})
    expect((await reconcileCapturedJazzBoardTail({...deps,capture})).status).toBe("reconciled")
    expect(capture).not.toHaveBeenCalled();expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1])
    expect(saved?.state).toBe("confirmed")
  })
})

describe("bounded empty-folder and three-child promotion",()=>{
  for(const count of [0,3])it("validates and freezes the "+count+"-child snapshot and reconciliation",async()=>{
    const folder=node("folder",{styleType:"folder"});folder.type="folder"
    const children=Array.from({length:count},(_,i)=>node("child-"+i,{parentId:"folder"}))
    const local={content:board([folder,...children]),seq:4}
    const entities=jazzAdoptionPayload(local.content,"board-id")
    const previous:JazzBoardReconcileDependencies["previous"]=entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    const initial:JazzAdoptionCommand={boardId:"board-id",actorId:"actor-id",title:"Board",requestId:"initial",capturedSeq:4,entities}
    const ids=children.map(n=>n.id).sort()
    expect(folderNestedAdoptionTailIds(entities,previous,entities,true)).toEqual(ids)
    const tail={content:board([folder,...children.map((n,i)=>i===0?{...n,content:"Edited first"}:n)]),seq:5}
    const desired=jazzAdoptionPayload(tail.content,"board-id")
    expect(folderNestedAdoptionTailIds(entities,previous,desired)).toEqual(ids)
    expect(()=>validateProtectedAdoptionTail(initial,previous,desired)).not.toThrow()
    const bad=(id:string,patch:Record<string,unknown>)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
    for(const variant of [bad("folder",{label:{markdown:"Changed folder"}}),bad("folder",{parentId:"outside"}),[...desired,desired[0]],desired.slice(1)])
      expect(()=>validateProtectedAdoptionTail(initial,previous,variant)).toThrow()
    if(count){
      for(const variant of [bad("child-2",{parentId:null}),bad("child-1",{content:{markdown:"blob:bad"}}),bad("child-2",{properties:{}}),[...desired.slice(0,3),desired[2]]])
        expect(()=>validateProtectedAdoptionTail(initial,previous,variant)).toThrow()
      expect(()=>folderNestedAdoptionTailIds(entities,previous,entities)).toThrow()
    }
    // Initial command retains exact identity and complete snapshot across a lost response.
    const {deps,setLocal}=makeDeps()
    setLocal(local)
    const initialSent:JazzAdoptionCommand[]=[]
    deps.send=async command=>{initialSent.push(structuredClone(command));if(initialSent.length===1)throw Error("response lost");return {boardId:command.boardId,adopted:true,capturedSeq:command.capturedSeq,entityCount:command.entities.length}}
    expect((await adoptCapturedJazzBoard(deps)).status).toBe("failed")
    const capture=vi.fn(async()=>{throw Error("Must replay frozen initial")})
    expect((await adoptCapturedJazzBoard({...deps,capture})).status).toBe("adopted")
    expect(capture).not.toHaveBeenCalled();expect(initialSent).toHaveLength(2);expect(initialSent[0]).toEqual(initialSent[1])
    expect(initialSent[0].entities).toEqual(entities)
    let saved:JazzAdoptionReconcileJournal|undefined
    const sent:JazzAdoptionReconcileJournal["command"][]=[]
    const reconcile:JazzBoardReconcileDependencies={boardId:"board-id",actorId:"actor-id",hasExclusiveWriterFence:()=>true,withWriterFence:async run=>run(),flushPersistence:async()=>{},
      capture:async()=>tail,initial,previous,previousCapturedSeq:4,requestId:()=>"bounded-tail",
      loadReconcileJournal:async()=>saved,saveReconcileJournal:async value=>{saved=structuredClone(value)},
      sendReconcile:async command=>{sent.push(structuredClone(command));if(sent.length===1)throw Error("response lost");return {receiptId:"bounded-receipt",capturedSeq:5,replayed:true,snapshotHash:"b".repeat(64)}}}
    expect((await reconcileCapturedJazzBoardTail(reconcile)).status).toBe("failed")
    expect(saved?.state).toBe("pending")
    expect((await reconcileCapturedJazzBoardTail({...reconcile,capture})).status).toBe("reconciled")
    expect(capture).not.toHaveBeenCalled();expect(sent).toHaveLength(2);expect(sent[0]).toEqual(sent[1])
    expect(sent[0].entities).toEqual(desired);expect(saved?.state).toBe("confirmed")
  })
})

describe("Wave121 frozen folder PDF promotion",()=>{
  const outer=node("outer",{styleType:"folder"});outer.type="folder"
  const inner=node("inner",{styleType:"folder",parentId:"outer"});inner.type="folder"
  const ordinary=node("ordinary",{parentId:"inner",label:{markdown:"Original caption",color:"blue"}})
  const title="Nested scan.pdf",doc=node("pdf",{noteType:"document",parentId:"inner",label:{markdown:title},properties:{status:{type:"keyword",value:"completed"}}})
  const documents=[{id:"pdf",title,pages:2,chunks:[{index:0,text:"first page",page:1},{index:1,text:"second page",page:2}]}]
  const entities=jazzAdoptionPayload(board([outer,inner,ordinary,doc]),"board-id",documents)
  const initial:JazzAdoptionCommand={boardId:"board-id",actorId:"actor-id",title:"Nested PDF",requestId:"initial",capturedSeq:4,entities,documents}
  const previous=entities.map(row=>({...row,version:1,payload:{...row.payload,version:1} as typeof row.payload}))
  it("admits exact folder parent graph and one caption/body participant",()=>{
    expect(entities.find(row=>row.payload.id==="pdf")?.payload.parentId).toBe("inner")
    expect(()=>validateProtectedAdoptionTail(initial,previous,entities)).not.toThrow()
    const changed=(id:string,patch:Record<string,unknown>)=>entities.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
    const label={markdown:"New caption",color:"blue"}
    const caption=changed("ordinary",{label})
    const combined=changed("ordinary",{label,content:{markdown:"new body"}})
    expect(()=>validateProtectedAdoptionTail(initial,previous,caption)).not.toThrow()
    expect(()=>validateProtectedAdoptionTail(initial,previous,combined)).not.toThrow()
    const captionAck=previous.map(row=>row.payload.id==="ordinary"?{...row,version:2,payload:{...row.payload,version:2,label}}:row)
    expect(()=>validateProtectedAdoptionTail(initial,captionAck,combined)).not.toThrow()
    const updated=changed("ordinary",{content:{markdown:"new body"}})
    expect(()=>validateProtectedAdoptionTail(initial,previous,updated)).not.toThrow()
    const acknowledged=previous.map(row=>row.payload.id==="ordinary"?{...row,version:2,payload:{...row.payload,version:2,content:{markdown:"new body"}}}:row)
    expect(()=>validateProtectedAdoptionTail(initial,acknowledged,changed("ordinary",{content:{markdown:"later body"}}))).not.toThrow()
    expect(()=>validateProtectedAdoptionTail(initial,acknowledged,entities)).not.toThrow()
    const forged=previous.map(row=>row.payload.id==="ordinary"?{...row,payload:{...row.payload,content:{markdown:"forged baseline"}}}:row)
    expect(()=>validateProtectedAdoptionTail(initial,forged,updated)).toThrow(/folder PDF/)
    for(const bad of [changed("ordinary",{parentId:"outer"}),changed("ordinary",{content:{markdown:"new body",style:"forged"}}),changed("ordinary",{content:{markdown:"x".repeat(16001)}}),changed("ordinary",{content:{markdown:"asset:secret"}}),changed("pdf",{parentId:"outer"}),changed("inner",{parentId:null}),changed("ordinary",{label:{markdown:"changed",color:"red"}}),changed("ordinary",{label:{markdown:"x".repeat(2001),color:"blue"}}),changed("ordinary",{label:{markdown:"asset:secret",color:"blue"}}),changed("outer",{label:{markdown:"changed"}}),entities.slice(1),[...entities,entities[0]]])
      expect(()=>validateProtectedAdoptionTail(initial,previous,bad)).toThrow(/folder PDF/)
    expect(()=>validateProtectedAdoptionTail(initial,previous.map(row=>row.payload.id==="pdf"?{...row,version:2,payload:{...row.payload,version:2}}:row),entities)).toThrow(/folder PDF/)
    const more=jazzAdoptionPayload(board([outer,inner,ordinary,node("second",{parentId:"inner"}),doc]),"board-id",documents)
    const moreInitial={...initial,entities:more}
    const morePrevious=more.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    const both=more.map(row=>["ordinary","second"].includes(String(row.payload.id))?{...row,payload:{...row.payload,content:{markdown:"second participant"}}}:row)
    expect(()=>validateProtectedAdoptionTail(moreInitial,morePrevious,both)).not.toThrow()
    const bothAck=both.map(row=>{const version=["ordinary","second"].includes(String(row.payload.id))?2:1;return {...row,version,payload:{...row.payload,version}}})
    expect(()=>validateProtectedAdoptionTail(moreInitial,bothAck,more)).not.toThrow()
    expect(()=>validateProtectedAdoptionTail(moreInitial,bothAck,both)).not.toThrow()
    const firstOnly=more.map(row=>row.payload.id==="ordinary"?{...row,payload:{...row.payload,label}}:row)
    const firstAck=firstOnly.map(row=>{const version=row.payload.id==="ordinary"?2:1;return {...row,version,payload:{...row.payload,version}}})
    const secondOnly=firstOnly.map(row=>row.payload.id==="second"?{...row,payload:{...row.payload,content:{markdown:"late second"}}}:row)
    expect(()=>validateProtectedAdoptionTail(moreInitial,firstAck,secondOnly)).toThrow(/folder PDF/)
    const three=jazzAdoptionPayload(board([outer,inner,ordinary,node("second",{parentId:"outer"}),node("third",{parentId:"inner"}),doc]),"board-id",documents)
    const threeInitial={...initial,entities:three}
    const threePrevious=three.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
    const editedIds=["ordinary","second"]
    const edits=(ids:string[])=>three.map(row=>ids.includes(String(row.payload.id))?{...row,payload:{...row.payload,content:{markdown:"edited "+row.payload.id}}}:row)
    const paired=edits(editedIds)
    expect(()=>validateProtectedAdoptionTail(threeInitial,threePrevious,paired)).not.toThrow()
    const pairedAck=paired.map(row=>{const version=editedIds.includes(String(row.payload.id))?2:1;return {...row,version,payload:{...row.payload,version}}})
    expect(()=>validateProtectedAdoptionTail(threeInitial,pairedAck,edits(["third"]))).toThrow(/folder PDF/)
    expect(()=>validateProtectedAdoptionTail(threeInitial,threePrevious,edits([...editedIds,"third"]))).toThrow(/folder PDF/)
    const reverted=three.map(row=>{const version=editedIds.includes(String(row.payload.id))?3:1;return {...row,version,payload:{...row.payload,version}}})
    expect(()=>validateProtectedAdoptionTail(threeInitial,reverted,edits(["ordinary","third"]))).toThrow(/folder PDF/)
    for(const [id,patch] of [["second",{parentId:"inner"}],["pdf",{label:{markdown:"changed.pdf"}}],["inner",{label:{markdown:"changed"}}],["ordinary",{label:{markdown:"changed",color:"red"}}]] as const){
      const invalid=paired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
      expect(()=>validateProtectedAdoptionTail(threeInitial,threePrevious,invalid)).toThrow(/folder PDF/)
    }
    expect(()=>jazzAdoptionPayload(board([outer,inner,ordinary,{...doc,data:{...doc.data!,parentId:"missing"}}]),"board-id",documents)).toThrow()
    expect(()=>jazzAdoptionPayload(board([outer,inner,ordinary,doc,imageNode("img","image/png","iVBORw0KGgo=")]),"board-id",documents)).toThrow()
  })
  it("keeps frozen request and refuses stale local PDF sidecars before cutover",async()=>{
    const capture={content:board([outer,inner,ordinary,doc]),seq:4,documents}
    const changed={...capture,documents:[{...documents[0],chunks:[documents[0].chunks[0],{...documents[0].chunks[1],text:"changed"}]}]}
    const send=vi.fn(async(command:JazzAdoptionCommand)=>({boardId:command.boardId,adopted:true as const,capturedSeq:command.capturedSeq,entityCount:command.entities.length}))
    const {deps,getJournal}=makeDeps({capture:async()=>capture,current:async()=>changed,send})
    expect(await adoptCapturedJazzBoard(deps)).toMatchObject({status:"blocked",reason:"newer-local-edits"})
    const frozen=structuredClone(getJournal()?.command)
    expect(frozen?.documents).toEqual(documents)
    expect(deps.confirmRegistryFlip).not.toHaveBeenCalled()
    deps.current=async()=>capture
    expect(await adoptCapturedJazzBoard(deps)).toMatchObject({status:"adopted"})
    expect(send.mock.calls.map(([command])=>command)).toEqual([frozen,frozen])
  })
})
