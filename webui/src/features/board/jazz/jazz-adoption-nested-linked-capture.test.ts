import {afterEach,expect,it,vi} from "vitest"
import {asNodeId} from "@canvas-harness/core"
import type {BoardContent} from "../model"
import {BoardPersistence} from "../persist/local/board-persistence"
import {BoardRegistry,newLocalBoard} from "../persist/local/board-registry"
import {IndexedDbEngine} from "../persist/local/indexeddb-engine"
import {createLocalStores,getLocalStores} from "@/features/local-stores"
import {currentJazzIdentity} from "./jazz-auth-client"
import type {NoteNodeData} from "../harness/convert/note-to-node"
import {captureEntities,promoteLocalJazzBoard} from "./promote-local-jazz-board"
import {serializeCapturedImages,validateProtectedAdoptionTail,type JazzAdoptionCommand,type JazzAdoptionReconcileCommand} from "./jazz-board-adoption"

vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
const identity={id:crypto.randomUUID(),accountId:crypto.randomUUID(),name:"Fixture owner"}
const fixture=()=>{
  const meta=newLocalBoard("Nested folder with three linked notes",1000),boardId=meta.id
  const outerId=crypto.randomUUID().replace(/-/g,""),folderId=crypto.randomUUID().replace(/-/g,""),rootId=crypto.randomUUID().replace(/-/g,""),childId=crypto.randomUUID().replace(/-/g,""),linkId=crypto.randomUUID().replace(/-/g,""),thirdId=crypto.randomUUID().replace(/-/g,""),secondLinkId=crypto.randomUUID().replace(/-/g,"")
  const make=(id:string,x:number,content:string)=>({
    id,type:"sheet",x,y:2,w:100,h:80,z:0,angle:0,content,style:{},groups:[],
    data:{noteType:"note",styleType:"sheet",version:1,graphUid:boardId,properties:{},parentId:folderId,label:{markdown:id}},
  }) as unknown as BoardContent["nodes"][number]
  const edge={id:linkId,pathStyle:"straight",z:1,source:{nodeId:rootId,localOffset:{x:100,y:40}},target:{nodeId:childId,localOffset:{x:0,y:40}},content:"Original connector",style:{strokeColor:"#abcdef"},groups:[],data:{version:1,createdAt:"2026-01-01T00:00:00.000Z",graphUid:boardId,parentId:folderId}} as unknown as BoardContent["edges"][number]
  const content:BoardContent={schemaVersion:1 as BoardContent["schemaVersion"],nodes:[
    {...make(folderId,1,""),type:"folder",data:{...make(folderId,1,"").data,styleType:"folder",parentId:outerId,label:{markdown:"Original folder"}}} as BoardContent["nodes"][number],
    {...make(outerId,1,""),type:"folder",data:{...make(outerId,1,"").data,styleType:"folder",parentId:null,label:{markdown:"Outer folder"}}} as BoardContent["nodes"][number],
    make(rootId,1,"Untouched note body"),
    make(childId,200,"Original local subpage body"),
    make(thirdId,400,"Third unchanged note"),
  ],edges:[edge,{...structuredClone(edge),id:secondLinkId as typeof edge.id,source:{nodeId:asNodeId(childId),localOffset:{x:100,y:40}},target:{nodeId:asNodeId(thirdId),localOffset:{x:0,y:40}},content:"Second connector",z:2}],groups:[]}
  return {meta,boardId,outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}
}

const versioned=(rows:JazzAdoptionCommand["entities"]):JazzAdoptionReconcileCommand["previous"]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const setup=(engine:IndexedDbEngine)=>{
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  vi.stubGlobal("navigator",{locks:{request:async(_name:string,_options:unknown,run:(lock:object)=>Promise<unknown>)=>run({})}})
}
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})

it("admits exact converted connector IDs, rejects dangling endpoint before journal save, keeps source recoverable",async()=>{
  const dbName="wave136-adoption-multi-connector-admission-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(dbName)
  const {meta,boardId,outerId,folderId,rootId,childId,linkId,thirdId,secondLinkId,content}=fixture()
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await new BoardRegistry({engine}).createBoard(meta)
    await engine.put("snapshots",{content,seq:4},boardId)
    const capture=await persistence.captureForAdoption()
    const rows=captureEntities(capture.content,boardId,capture.documents)
    expect(rows.map(row=>row.payload.id)).toEqual([folderId,outerId,rootId,childId,thirdId,linkId,secondLinkId])
    expect(rows[0].payload).toMatchObject({style:{type:"folder"},label:{markdown:"Original folder"},parentId:outerId})
    expect(rows[1].payload).toMatchObject({style:{type:"folder"},label:{markdown:"Outer folder"},parentId:null})
    for(const row of rows.slice(2))expect(row.payload.parentId).toBe(folderId)
    expect(rows[5]).toMatchObject({kind:"link",payload:{id:linkId,source:rootId,target:childId,createdAt:"2026-01-01T00:00:00.000Z",label:{markdown:"Original connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
    expect(rows[6]).toMatchObject({kind:"link",payload:{id:secondLinkId,source:childId,target:thirdId,parentId:folderId,label:{markdown:"Second connector"},properties:{startPoint:{isLocalOffset:true,position:{x:100,y:40}},endPoint:{isLocalOffset:true,position:{x:0,y:40}}}}})
    expect(rows[3].payload.content).toMatchObject({markdown:"Original local subpage body"})
    const initial:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"initial",capturedSeq:capture.seq,entities:rows}
    const previous=versioned(rows)
    expect(()=>validateProtectedAdoptionTail(initial,previous,rows)).not.toThrow()
    expect(()=>validateProtectedAdoptionTail(initial,previous,rows.slice().reverse())).not.toThrow()
    const bad=structuredClone(content)
    bad.edges[1]!.target={nodeId:asNodeId(crypto.randomUUID().replace(/-/g,"")),localOffset:{x:0,y:40}}
    await engine.put("snapshots",{content:bad,seq:5},boardId)
    setup(engine)
    const send=vi.fn();vi.stubGlobal("fetch",send)
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
    expect(send).not.toHaveBeenCalled()
    expect(await engine.get("sync_meta",boardId)).toBeUndefined()
    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
    persistence.close();engine.close();engine=await IndexedDbEngine.open(dbName);persistence=new BoardPersistence(boardId,{engine})
    expect((await persistence.captureForAdoption()).content).toEqual(bad)
    expect(await engine.get("sync_meta",boardId)).toBeUndefined()
  }finally{persistence.close();engine.close()}
})


it("replays the exact old frozen six-record linked-folder request without expanding into a seven-record graph",async()=>{
  const name="wave136-frozen-folder-link-"+crypto.randomUUID()
  let engine=await IndexedDbEngine.open(name)
  const {meta,boardId,content,outerId,folderId}=fixture()
  const smaller=structuredClone(content)
  smaller.nodes=smaller.nodes.filter(node=>node.id!==outerId).map(node=>{
    if(node.id!==folderId)return node
    if(!node.data)throw Error("Missing folder metadata")
    return {...node,data:{...node.data,parentId:null}}
  })
  const first:JazzAdoptionCommand={boardId,actorId:identity.accountId,title:meta.title,requestId:"old-frozen-request",capturedSeq:4,entities:captureEntities(smaller,boardId)}
  expect(first.entities).toHaveLength(6)
  const journal={initial:first,acknowledgedSeq:4,baseline:versioned(first.entities)}
  const frozen=JSON.stringify(first)
  let calls=0
  const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    expect(String(input)).toBe("/patchboard-private/api/boards/adopt")
    expect(init?.body).toBe(frozen);calls++
    return Response.json({boardId,adopted:true,replayed:true,capturedSeq:4,entityCount:6})
  })
  let persistence=new BoardPersistence(boardId,{engine})
  try{
    await new BoardRegistry({engine}).createBoard(meta)
    await engine.put("snapshots",{content:smaller,seq:4},boardId)
    await engine.put("sync_meta",{boardId,syncedSeq:0,jazzAdoption:journal})
    await engine.put("snapshots",{content,seq:5},boardId)
    persistence.close();engine.close();engine=await IndexedDbEngine.open(name);persistence=new BoardPersistence(boardId,{engine})
    setup(engine);vi.stubGlobal("fetch",send)
    await expect(promoteLocalJazzBoard(boardId,identity)).rejects.toThrow(/reconciliation slice/)
    expect(calls).toBe(1)
    expect(await engine.get("sync_meta",boardId)).toEqual({boardId,syncedSeq:0,jazzAdoption:journal})
    expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
    expect((await persistence.captureForAdoption()).content).toEqual(content)
  }finally{persistence.close();engine.close()}
})
it("preserves folder link parent and an absent stored creation stamp deterministically",()=>{
  const {boardId,content,secondLinkId,folderId}=fixture()
  const data=content.edges[1]!.data
  if(!data)throw new Error("Missing fixture edge data")
  Reflect.deleteProperty(data,"createdAt")
  const a=captureEntities(content,boardId),b=captureEntities(content,boardId)
  expect(a).toEqual(b)
  expect(a.find(r=>r.payload.id===secondLinkId)?.payload).toMatchObject({parentId:folderId})
  expect(a.find(r=>r.payload.id===secondLinkId)?.payload.createdAt).toBeUndefined()
})


it("freezes a local PNG in the linked child folder without reparenting it", async () => {
  const { boardId, content, folderId, outerId, childId } = fixture()
  const imageId = crypto.randomUUID().replace(/-/g, "")
  const localUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII="
  const image = {
    ...content.nodes[2]!, id: asNodeId(imageId), type: "image", content: "",
    data: {
      noteType: "note", styleType: "image", version: 1, graphUid: boardId, parentId: folderId,
      properties: { imageUrl: { type: "image", image: { url: localUrl } } },
    },
  } as unknown as BoardContent["nodes"][number]
  content.nodes.push(image)
  const images = await serializeCapturedImages(content, boardId)
  const entities = captureEntities(content, boardId, [], images)
  expect(images).toHaveLength(1)
  expect(entities.find(row => row.payload.id === imageId)?.payload).toMatchObject({
    parentId: folderId, graphUid: boardId,
    properties: { imageUrl: { image: {
      url: "/patchboard-private/api/assets?board_id=" + boardId + "&asset_id=" + images[0]!.assetId,
    } } },
  })
  const initial = { boardId, actorId: identity.accountId, title: "Test", requestId: "captured", capturedSeq: 4, entities, images }
  const moved = entities.map(row => row.payload.id === imageId ? { ...row, payload: { ...row.payload, parentId: outerId } } : row)
  expect(() => validateProtectedAdoptionTail(initial, versioned(entities), moved)).toThrow()
  expect(() => captureEntities({ ...content, edges: [] }, boardId, [], images)).toThrow()
  const invalid = structuredClone(content)
  const invalidImage = invalid.nodes[invalid.nodes.length - 1]!
  if (!invalidImage.data) throw new Error("Missing image metadata")
  invalidImage.data.parentId = childId
  expect(() => captureEntities(invalid, boardId, [], images)).toThrow()
  expect(JSON.stringify(content)).toContain(localUrl)
})

it("keeps local authority when a nested image changes at the same sequence after verification", async () => {
  const name = "nested-image-cutover-" + crypto.randomUUID()
  let engine = await IndexedDbEngine.open(name)
  const { meta, boardId, folderId, outerId, content } = fixture()
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII="
  const updatedPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+mgioAAAAASUVORK5CYII="
  const jpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q=="
  const images = [
    { id: asNodeId("a".repeat(32)), parentId: folderId, url: png },
    { id: asNodeId("b".repeat(32)), parentId: outerId, url: jpeg },
  ]
  const imageNode = ({ id, parentId, url }: (typeof images)[number]) => {
    const data: NoteNodeData = {
      noteType: "note", styleType: "image", version: 1, graphUid: boardId, parentId,
      properties: { imageUrl: { type: "image", image: { url } } },
    }
    return { ...content.nodes[2]!, id, type: "image", content: "", data } as unknown as BoardContent["nodes"][number]
  }
  content.nodes.push(...images.map(imageNode))
  const replacement = structuredClone(content)
  const changedImage = imageNode({ ...images[0]!, url: updatedPng })
  replacement.nodes = replacement.nodes.map(node => node.id === changedImage.id ? changedImage : node)

  const seq = 4
  const adopt = "/patchboard-private/api/boards/adopt"
  const read = "/patchboard-private/api/canvas?board_id=" + encodeURIComponent(boardId)
  const calls: string[] = []
  let frozen: string | undefined
  let captured: JazzAdoptionCommand | undefined
  try {
    await new BoardRegistry({ engine }).createBoard(meta)
    await engine.put("snapshots", { content, seq }, boardId)
    setup(engine)
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push(url)
      if (url === adopt) {
        frozen = String(init?.body)
        captured = JSON.parse(frozen) as JazzAdoptionCommand
        expect(captured.capturedSeq).toBe(seq)
        expect(captured.images).toHaveLength(2)
        for (const { id, parentId, url: original } of images) {
          const sidecar = captured.images?.find(row => row.entityId === id)
          expect(sidecar?.base64).toBe(original.split(",")[1])
          expect(captured.entities.find(row => row.payload.id === id)?.payload.parentId).toBe(parentId)
        }
        return Response.json({ boardId, adopted: true, replayed: false, capturedSeq: seq, entityCount: captured.entities.length })
      }
      if (url === adopt + "/verify-capture") {
        expect(String(init?.body)).toBe(frozen)
        return Response.json({ boardId, verified: true, documentCount: 0 })
      }
      if (url === read) {
        if (!captured) throw new Error("Missing captured image command")
        const competing = new BoardPersistence(boardId, { engine })
        try {
          // A local fold may replace the bytes without advancing the sequence.
          await competing.foldBase(replacement, seq)
          expect(await competing.captureForAdoption()).toMatchObject({ seq, content: replacement })
        } finally {
          competing.close()
        }
        return Response.json({ board_id: boardId, role: "owner", entities: versioned(captured.entities) })
      }
      throw new Error("Unexpected adoption route: " + url)
    }))

    await expect(promoteLocalJazzBoard(boardId, identity)).rejects.toThrow("Board content changed during promotion")
    expect(calls).toEqual([adopt, adopt + "/verify-capture", read])
    engine.close()
    engine = await IndexedDbEngine.open(name)
    expect(await new BoardRegistry({ engine }).getBoard(boardId)).toMatchObject({ kind: "local-only" })
    expect(await engine.get("snapshots", boardId)).toEqual({ content: replacement, seq })
    const pending = await engine.get<{ jazzAdoption: { initial: JazzAdoptionCommand } }>("sync_meta", boardId)
    expect(JSON.stringify(pending?.jazzAdoption.initial)).toBe(frozen)
  } finally {
    engine.close()
  }
})
