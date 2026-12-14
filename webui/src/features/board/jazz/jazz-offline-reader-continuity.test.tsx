import React from "react"
import { createHash } from "node:crypto"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router"
import { afterEach, expect, it, vi } from "vitest"
import { createLocalStores, getLocalStores } from "@/features/local-stores"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import { JazzOfflineReader } from "./jazz-offline-reader"
import { formatJazzCanvasEntity,loadJazzCanvas,patchJazzCanvasMarkdown,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { currentJazzIdentity } from "./jazz-auth-client"
import { forgetOfflineIdentity, rememberVerifiedOfflineIdentity } from "./jazz-offline-identity"
import { JazzNoteOutbox } from "./jazz-note-outbox"
import { JazzOfflineReplica, offlineReplicaAccessLostEvent } from "./jazz-offline-replica"

vi.mock("@/features/local-stores",async original=>({
  ...(await original<typeof import("@/features/local-stores")>()),getLocalStores:vi.fn(),
}))
vi.mock("./jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
vi.mock("./jazz-canvas-api",async original=>({
  ...(await original<typeof import("./jazz-canvas-api")>()),loadJazzCanvas:vi.fn(),
  formatJazzCanvasEntity:vi.fn(),patchJazzCanvasMarkdown:vi.fn(),
}))
const identity={id:"synthetic-subject",accountId:"synthetic-account",name:"Synthetic editor"}
const scope={subjectId:identity.id,accountId:identity.accountId,boardId:"offline-continuity-board"}
const mkNote=(id:string,title:string):JazzCanvasRecord=>({id,boardId:scope.boardId,kind:"node",version:1,updatedBy:"synthetic",
  payload:{id,graphUid:scope.boardId,type:"note",parentId:"geometry-folder",style:{type:"rectangle"},
    label:{markdown:title,color:"blue"},content:{markdown:"Unchanged body"},minWidth:80,minHeight:60,
    properties:{nodePosition:{type:"position",position:{x:40,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}},version:1}})
const a=mkNote("note-a","Move note"),b=mkNote("note-b","Resize note")
const folder:JazzCanvasRecord={...a,id:"geometry-folder",
  payload:{...a.payload,id:"geometry-folder",parentId:null,style:{type:"folder"},label:{markdown:"Geometry folder"}}}
const snapshot:JazzCanvasSnapshot={board_id:scope.boardId,role:"member",entities:[folder,a,b]}
const banner="Draft synced — refresh offline copy"
const expectedCall=(row:JazzNoteOutboxRecord)=>[scope.boardId,{entity_id:row.entityId,expected_version:row.expectedVersion,request_id:row.requestId,patch:row.patch},scope.accountId]
function receiptId(row:JazzNoteOutboxRecord){
  const bytes=createHash("sha256").update(["dim0:canvas-batch:receipt:v1",row.boardId,row.accountId,row.requestId].join("\0")).digest().subarray(0,16)
  bytes[6]=(bytes[6]&15)|0x50
  bytes[8]=(bytes[8]&63)|0x80
  const h=bytes.toString("hex")
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-")
}
function mountReader(){
  const root=createRootRoute()
  const board=createRoute({getParentRoute:()=>root,path:"/offline/$id",
    validateSearch:(raw:Record<string,unknown>)=>({root_id:typeof raw.root_id==="string"?raw.root_id:undefined}),component:JazzOfflineReader})
  const downloads=createRoute({getParentRoute:()=>root,path:"/offline"})
  const online=createRoute({getParentRoute:()=>root,path:"/boards"})
  const history=createMemoryHistory({initialEntries:["/offline/offline-continuity-board?root_id=geometry-folder"]})
  const router=createRouter({routeTree:root.addChildren([board,downloads,online]),history})
  return render(React.createElement(RouterProvider,{router}))
}
const status=(name:string)=>within(screen.getByRole("button",{name:"Open note "+name}).closest("article")!)
  .queryAllByRole("status").map(el=>el.textContent)

let db:IndexedDbEngine|undefined
afterEach(()=>{
  cleanup()
  expect(fetch).not.toHaveBeenCalled()
  forgetOfflineIdentity();db?.close()
  vi.restoreAllMocks();vi.unstubAllGlobals()
})

it("preserves offline reader drafts and reports success only after the geometry queue drains",async()=>{
  let online=false
  vi.spyOn(navigator,"onLine","get").mockImplementation(()=>online)
  vi.stubGlobal("fetch",vi.fn(async()=>{throw Error("No fetch allowed in offline qualification")}))
  db=await IndexedDbEngine.open("partial-geometry-"+crypto.randomUUID())
  const queue=new JazzNoteOutbox(db), replica=new JazzOfflineReplica(db)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  rememberVerifiedOfflineIdentity(scope)
  await replica.save(scope,"Offline continuity fixture",snapshot)
  const offline=mountReader()
  await screen.findByRole("heading",{name:"Geometry folder"})
  const first=()=>screen.getByRole("button",{name:"Open note Move note"})
  const second=()=>screen.getByRole("button",{name:"Open note Resize note"}) as HTMLButtonElement
  const numberInput=(name:string)=>screen.getByRole("spinbutton",{name}) as HTMLInputElement
  fireEvent.click(first())
  fireEvent.click(await screen.findByRole("button",{name:"Edit offline Markdown"}))
  fireEvent.change(screen.getByRole("textbox",{name:"Offline Markdown draft"}),{target:{value:"A transient text draft"}})
  expect(second().disabled).toBe(true)
  fireEvent.click(screen.getByRole("button",{name:"Cancel"}))
  expect(second().disabled).toBe(false)
  expect(await queue.list(scope)).toEqual([])

  fireEvent.click(screen.getByRole("button",{name:"Move offline note"}))
  const x=numberInput("Offline X"), y=numberInput("Offline Y")
  fireEvent.change(x,{target:{value:"140"}})
  fireEvent.change(y,{target:{value:"160"}})
  const read=JazzOfflineReplica.prototype.read
  let release!:()=>void
  const localRead=new Promise<void>(resolve=>{release=resolve})
  const focusRead=vi.spyOn(JazzOfflineReplica.prototype,"read").mockImplementationOnce(async function(
    this:JazzOfflineReplica,...args
  ){
    await localRead
    return read.apply(this,args)
  })
  try {
    await act(async()=>{window.dispatchEvent(new Event("focus"))})
    await waitFor(()=>expect(focusRead).toHaveBeenCalledTimes(1))
    expect(numberInput("Offline X")).toBe(x)
    expect(x.value).toBe("140")
    expect(y.value).toBe("160")
    expect(second().disabled).toBe(true)
    expect(screen.getByText("Board root").closest("a")?.getAttribute("aria-disabled")).toBe("true")
    expect(await queue.list(scope)).toEqual([])
  } finally { release() }
  await act(async()=>{await focusRead.mock.results[0]?.value})
  expect(numberInput("Offline X")).toBe(x)
  expect(x.value).toBe("140")
  focusRead.mockRestore()
  fireEvent.click(screen.getByRole("button",{name:"Save offline position"}))
  await waitFor(()=>expect(screen.queryByRole("spinbutton",{name:"Offline X"})).toBeNull())
  const [move]=await queue.list(scope)
  if(!move)throw Error("Expected a durable move request")
  expect(move).toMatchObject({...scope,entityId:a.id,geometryParentId:folder.id,expectedVersion:1,
    state:"pending",patch:{position:{x:140,y:160}}})
  fireEvent.click(first())
  expect(status("Move note")).toEqual(["Pending sync"])
  expect(status("Resize note")).toEqual([])

  fireEvent.click(second())
  fireEvent.click(screen.getByRole("button",{name:"Resize offline note"}))
  const width=numberInput("Offline width")
  fireEvent.change(width,{target:{value:""}})
  expect(screen.getByText("Board root").closest("a")?.getAttribute("aria-disabled")).toBe("true")
  fireEvent.change(width,{target:{value:"320"}})
  expect(screen.getByRole("link",{name:"Board root"})).toBeTruthy()
  fireEvent.change(width,{target:{value:"480"}})
  fireEvent.change(numberInput("Offline height"),{target:{value:"240"}})
  fireEvent.click(screen.getByRole("button",{name:"Save offline size"}))
  await waitFor(()=>expect(screen.queryByRole("spinbutton",{name:"Offline width"})).toBeNull())
  const queued=await queue.list(scope)
  expect(queued).toHaveLength(2)
  expect(queued[0]).toEqual(move)
  const resize=queued[1]
  if(!resize)throw Error("Expected a durable resize request")
  expect(resize).toMatchObject({...scope,entityId:b.id,geometryParentId:folder.id,expectedVersion:1,
    state:"pending",patch:{size:{width:480,height:240}}})
  expect(move.requestId).toBeTruthy()
  expect(resize.requestId).toBeTruthy()
  fireEvent.click(second())
  expect(status("Move note")).toEqual(["Pending sync"])
  expect(status("Resize note")).toEqual(["Pending sync"])
  expect(screen.queryByText(banner)).toBeNull()
  offline.unmount()

  let canonical=structuredClone(snapshot)
  vi.mocked(loadJazzCanvas).mockImplementation(async()=>canonical)
  const receipts=new Map<string,ReturnType<typeof receipt>>()
  function receipt(row:JazzNoteOutboxRecord){
    return {receiptId:receiptId(row),entities:[{id:row.entityId,version:row.expectedVersion+1,updatedBy:scope.accountId}],replayed:false}
  }
  vi.mocked(formatJazzCanvasEntity).mockImplementation(async(board,input,account)=>{
    expect(board).toBe(scope.boardId);expect(account).toBe(scope.accountId)
    const row=input.request_id===move.requestId?move:resize
    expect(input).toEqual(expectedCall(row)[1])
    const committed=receipts.get(row.requestId)
    if(committed)return {...committed,replayed:true}
    const result=receipt(row)
    receipts.set(row.requestId,result)
    canonical={...canonical,entities:canonical.entities.map(entity=>entity.id===row.entityId?{...entity,version:2,updatedBy:scope.accountId,
      payload:{...entity.payload,version:2,properties:{...entity.payload.properties as object,
        ...("position" in row.patch?{nodePosition:{type:"position",position:row.patch.position}}:
          "size" in row.patch?{nodeSize:{type:"size",size:row.patch.size}}:{})}}}:entity)}
    if(row.requestId===resize.requestId)throw Error("Synthetic resize acknowledgement lost after one commit")
    return result
  })

  online=true
  const partial=mountReader()
  await screen.findByRole("heading",{name:"Geometry folder"})
  await waitFor(()=>expect(vi.mocked(formatJazzCanvasEntity).mock.calls).toEqual([expectedCall(move),expectedCall(resize)]))
  await waitFor(()=>{
    expect(status("Move note")).toEqual([])
    expect(status("Resize note")).toEqual(["Pending sync"])
  })
  expect(await queue.list(scope)).toEqual([resize])
  expect(receipts.size).toBe(2)
  expect(screen.queryByText(banner),"Board-level success must be hidden while a durable request remains").toBeNull()
  partial.unmount()

  mountReader()
  await screen.findByText(banner)
  expect(await queue.list(scope)).toEqual([])
  expect(vi.mocked(formatJazzCanvasEntity).mock.calls).toEqual([expectedCall(move),expectedCall(resize),expectedCall(resize)])
  expect(receipts.size).toBe(2)
  expect(canonical.entities.filter(e=>e.id===a.id||e.id===b.id).map(e=>[e.id,e.version])).toEqual([[a.id,2],[b.id,2]])
  expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
  expect((await replica.read(scope))?.snapshot).toEqual(snapshot)
})


it("discards a late offline focus read after access loss, including after reopening IndexedDB", async () => {
  vi.clearAllMocks()
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
  vi.stubGlobal("fetch", vi.fn(async () => { throw Error("Unexpected network request") }))
  const name = "offline-focus-loss-" + crypto.randomUUID()
  db = await IndexedDbEngine.open(name)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))
  rememberVerifiedOfflineIdentity(scope)
  const replica = new JazzOfflineReplica(db)
  const enqueue = vi.spyOn(JazzNoteOutbox.prototype, "enqueue")
  await replica.save(scope, "Focus fixture", snapshot)
  const reader = mountReader()
  fireEvent.click(await screen.findByRole("button", { name: "Open note Move note" }))
  fireEvent.click(await screen.findByRole("button", { name: "Edit offline Markdown" }))
  const draft = screen.getByRole("textbox", { name: "Offline Markdown draft" }) as HTMLTextAreaElement
  fireEvent.change(draft, { target: { value: "Not saved" } })

  // Capture the actual local row before removal. Delay only the return, not the read.
  const read = JazzOfflineReplica.prototype.read
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let captured = false
  const focusRead = vi.spyOn(JazzOfflineReplica.prototype, "read").mockImplementationOnce(async function (
    this: JazzOfflineReplica, ...args
  ) {
    const row = await read.apply(this, args)
    captured = row?.boardId === scope.boardId
    await gate
    return row
  })
  const unavailable = "This board is not available offline."
  try {
    await act(async () => { window.dispatchEvent(new Event("focus")) })
    await waitFor(() => expect(captured).toBe(true))
    expect(draft.isConnected).toBe(true)
    expect(draft.value).toBe("Not saved")
    // Same identity, route and network: only the scoped revocation invalidates the old read.
    await replica.remove(scope)
    await act(async () => {
      window.dispatchEvent(new CustomEvent(offlineReplicaAccessLostEvent, { detail: scope }))
    })
    expect(draft.isConnected).toBe(false)
    await screen.findByText(unavailable)
  } finally {
    release()
  }
  await act(async () => { expect(await focusRead.mock.results[0]?.value).toMatchObject({ snapshot }) })
  focusRead.mockRestore()
  expect(screen.getByText(unavailable)).toBeTruthy()
  expect(screen.queryByText("Geometry folder")).toBeNull()
  expect(await new JazzNoteOutbox(db).list(scope)).toEqual([])

  reader.unmount()
  db.close()
  db = await IndexedDbEngine.open(name)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))
  mountReader()
  await screen.findByText(unavailable)
  expect(await new JazzOfflineReplica(db).read(scope)).toBeNull()
  expect(await new JazzNoteOutbox(db).list(scope)).toEqual([])
  expect(enqueue).not.toHaveBeenCalled()
  expect(loadJazzCanvas).not.toHaveBeenCalled()
  expect(formatJazzCanvasEntity).not.toHaveBeenCalled()
  expect(patchJazzCanvasMarkdown).not.toHaveBeenCalled()
})
