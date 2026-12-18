import React from "react"
import { createHash } from "node:crypto"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router"
import { afterEach, expect, it, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { createLocalStores, getLocalStores } from "@/features/local-stores"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import { JazzOfflineReader } from "./jazz-offline-reader"
import { formatJazzCanvasEntity,loadJazzCanvas,patchJazzCanvasMarkdown,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { currentJazzIdentity } from "./jazz-auth-client"
import { forgetOfflineIdentity, rememberVerifiedOfflineIdentity } from "./jazz-offline-identity"
import { JazzNoteOutbox } from "./jazz-note-outbox"
import { JazzOfflineReparentJournal } from "./jazz-offline-reparent-journal"
import { notifyOfflineReparent } from "./jazz-offline-reparent-notify"
import { JazzOfflineReplica } from "./jazz-offline-replica"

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
function mountReader(route="/offline/offline-continuity-board?root_id=geometry-folder"){
  const root=createRootRoute()
  const board=createRoute({getParentRoute:()=>root,path:"/offline/$id",
    validateSearch:(raw:Record<string,unknown>)=>({root_id:typeof raw.root_id==="string"?raw.root_id:undefined}),component:JazzOfflineReader})
  const downloads=createRoute({getParentRoute:()=>root,path:"/offline"})
  const online=createRoute({getParentRoute:()=>root,path:"/boards"})
  const history=createMemoryHistory({initialEntries:[route]})
  const router=createRouter({routeTree:root.addChildren([board,downloads,online]),history})
  return render(React.createElement(RouterProvider,{router}))
}
const status=(name:string)=>within(screen.getByRole("button",{name:"Open note "+name}).closest("article")!)
  .queryAllByRole("status").map(el=>el.textContent)

let db:IndexedDbEngine|undefined
afterEach(()=>{
  cleanup()
  clearAccountLocale()
  expect(fetch).not.toHaveBeenCalled()
  forgetOfflineIdentity();db?.close()
  vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs()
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

it.each([
  { role: "member", publicRead: false, writable: true },
  { role: "owner", publicRead: false, writable: true },
  { role: "viewer", publicRead: false, writable: false },
  { role: "member", publicRead: true, writable: false },
] as const)("matches offline edit guidance to the open note for $role (public: $publicRead)", async ({ role, publicRead, writable }) => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
  vi.stubGlobal("fetch", vi.fn(async () => { throw Error("Unexpected request") }))
  db = await IndexedDbEngine.open("offline-guidance-" + crypto.randomUUID())
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))
  rememberVerifiedOfflineIdentity(scope)
  await new JazzOfflineReplica(db).save(scope, "Downloaded board", { ...snapshot, role, public_read: publicRead })
  const list = vi.spyOn(JazzNoteOutbox.prototype, "list")

  mountReader()
  fireEvent.click(await screen.findByRole("button", { name: "Open note Move note" }))
  await waitFor(() => expect(list).toHaveBeenCalled())
  await act(async () => { await list.mock.results[0].value })
  const note = within(screen.getByRole("region", { name: "Move note" }))
  for (const name of ["Rename", "Edit offline Markdown", "Move offline note", "Resize offline note"]) {
    expect(!!note.queryByRole("button", { name })).toBe(writable)
  }
  expect(screen.getByRole("status").textContent).toContain(writable ? "local drafts only" : "read only")
  expect(!!screen.queryByText(/Only a plain Text note can move between downloaded top-level folders/)).toBe(writable)

  act(() => applyAccountLocale("ru-RU", 1, localeSessionEpoch()))
  expect(screen.getByRole("status").textContent).toContain(writable ? "только локальные черновики" : "только чтение")
  expect(!!screen.queryByText(/между скачанными папками верхнего уровня/)).toBe(writable)
  expect(await new JazzNoteOutbox(db).list(scope)).toEqual([])
})


/** Build a real downloaded board with colliding folder labels; placement is by ID. */
async function mover(role: JazzCanvasSnapshot["role"] = "member", publicRead = false) {
  const local = { ...scope, boardId: crypto.randomUUID() }
  const node = (title: string, type = "folder", parentId: string | null = null): JazzCanvasRecord => {
    const id = crypto.randomUUID()
    return { ...a, id, boardId: local.boardId, payload: {
      ...a.payload, graphUid: local.boardId, id, label: { markdown: title }, style: { type }, parentId,
    } }
  }
  const source = node("Source")
  const target = node("Twin")
  const other = node("Twin")
  const note = node("Plain", "text", source.id)
  const sheet = node("Book", "sheet", source.id)
  const board = { board_id: local.boardId, role, public_read: publicRead, entities: [source, target, other, note, sheet] }
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
  vi.stubGlobal("fetch", vi.fn(async () => { throw Error("No writes during offline reader test") }))
  db = await IndexedDbEngine.open("folder-picker-" + crypto.randomUUID())
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(db))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  rememberVerifiedOfflineIdentity(local)
  const replica = new JazzOfflineReplica(db)
  const moves = new JazzOfflineReparentJournal(db)
  await replica.save(local, "Board", board)
  const open = (id: string) => mountReader("/offline/" + local.boardId + "?root_id=" + id)
  return { local, board, source, target, other, note, replica, moves, online, open }
}


it("saves one folder transfer, projects it after offline restart, then cancels only the unsent move", async () => {
  const { local, board, source, target, other, replica, moves, open } = await mover()
  const enqueue = vi.spyOn(JazzOfflineReparentJournal.prototype, "enqueue")
  const reader = open(source.id)
  fireEvent.click(await screen.findByRole("button", { name: "Open note Book" }))
  await screen.findByText(/Only a plain Text note/)
  expect(screen.queryByRole("combobox")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Open note Plain" }))
  const picker = await screen.findByRole("combobox", { name: "Destination folder" })
  const options = within(picker).getAllByRole("option") as HTMLOptionElement[]
  expect(options.map(option => option.value)).toEqual(["", target.id, other.id])
  expect(options[1].textContent).toContain(target.id)
  const save = screen.getByRole("button", { name: "Save folder move" }) as HTMLButtonElement
  expect(save.disabled).toBe(true)
  fireEvent.change(picker, { target: { value: target.id } })
  expect(await moves.read(local)).toBeNull()
  fireEvent.click(save)
  fireEvent.click(save)
  await screen.findByText("Folder move pending")
  expect(enqueue).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole("button", { name: "Open note Plain" })).toBeNull()
  const entry = await moves.read(local)
  expect(entry).toMatchObject({ destinationParentId: target.id, state: "pending" })
  expect((await replica.read(local))?.snapshot).toEqual(board)
  reader.unmount()

  open(target.id)
  fireEvent.click(await screen.findByRole("button", { name: "Open note Plain" }))
  expect(screen.queryByRole("combobox")).toBeNull()
  expect(screen.queryByRole("button", { name: "Edit offline Markdown" })).toBeNull()
  expect(await moves.read(local)).toEqual(entry)
  fireEvent.click(screen.getByRole("button", { name: "Cancel folder move" }))
  await waitFor(() => expect(screen.queryByText("Folder move pending")).toBeNull())
  expect(screen.queryByRole("button", { name: "Open note Plain" })).toBeNull()
  expect(await moves.read(local)).toBeNull()
  expect((await replica.read(local))?.snapshot).toEqual(board)
})


it("an attempted move has no cancel; a rejected move shows the original location and needs attention", async () => {
  const { local, source, target, note, replica, moves, open } = await mover("owner")
  const pending = await moves.enqueue((await replica.read(local))!, note.id, target.id)
  const attempted = await moves.markAttempt(pending)
  open(source.id)
  await screen.findByText("Folder move pending")
  expect(screen.queryByRole("button", { name: "Cancel folder move" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Open note Plain" })).toBeNull()
  await moves.reject(attempted)
  act(() => notifyOfflineReparent(local))
  await screen.findByText("Folder move needs attention")
  expect(screen.getByRole("button", { name: "Open note Plain" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Cancel folder move" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Retry folder move" })).toBeNull()
})


it("revalidates access on reconnect and stops on a viewer downgrade before sending", async () => {
  const { local, board, source, target, note, replica, moves, open, online } = await mover()
  await moves.enqueue((await replica.read(local))!, note.id, target.id)
  open(source.id)
  await screen.findByText("Folder move pending")
  vi.mocked(loadJazzCanvas).mockResolvedValue({ ...board, role: "viewer" })
  online.mockReturnValue(true)
  act(() => window.dispatchEvent(new Event("online")))
  await screen.findByText("Folder move needs attention")
  expect((await moves.read(local))?.state).toBe("conflict")
  expect(screen.queryByRole("button", { name: "Cancel folder move" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Discard rejected move and refresh" }))
  await screen.findByText("Could not update the folder move. Reopen this board.")
  expect((await moves.read(local))?.state).toBe("conflict")
  expect((await replica.read(local))?.snapshot).toEqual(board)
})


it("uses the committed replica after another tab acknowledges the move", async () => {
  const { local, source, target, note, replica, moves, open } = await mover()
  const pending = await moves.enqueue((await replica.read(local))!, note.id, target.id)
  open(source.id)
  await screen.findByText("Folder move pending")
  await moves.acknowledge(await moves.markAttempt(pending), {
    id: note.id, version: 2, parent_id: target.id, updatedBy: local.accountId,
  })
  act(() => notifyOfflineReparent(local, true))
  await screen.findByText(/Only a plain Text note/)
  expect(screen.queryByRole("button", { name: "Open note Plain" })).toBeNull()
  expect(screen.queryByText("Folder move pending")).toBeNull()
})


it.each([["viewer", false], ["owner", true]] as const)(
  "offers no folder transfer to %s (public read %s)", async (role, publicRead) => {
    const { source, open } = await mover(role, publicRead)
    const read = vi.spyOn(JazzOfflineReparentJournal.prototype, "read")
    open(source.id)
    fireEvent.click(await screen.findByRole("button", { name: "Open note Plain" }))
    await waitFor(() => expect(read).toHaveBeenCalled())
    await act(async () => { await read.mock.results[0].value })
    expect(screen.queryByRole("combobox")).toBeNull()
    expect(screen.queryByRole("button", { name: "Save folder move" })).toBeNull()
  },
)


it("clears only a rejected move after an explicit refresh with live write access", async () => {
  const { local, board, source, target, note, replica, moves, open, online } = await mover()
  const pending = await moves.enqueue((await replica.read(local))!, note.id, target.id)
  await moves.reject(await moves.markAttempt(pending))
  open(source.id)
  await screen.findByText("Folder move needs attention")
  const discard = "Discard rejected move and refresh"
  expect(screen.queryByRole("button", { name: discard })).toBeNull()
  const fresh = { ...board, entities: board.entities.map(row => row.id === target.id ?
    { ...row, version: 2, payload: { ...row.payload, version: 2, label: { markdown: "Updated" } } } : row) }
  vi.mocked(loadJazzCanvas).mockResolvedValue(fresh)
  online.mockReturnValue(true)
  act(() => window.dispatchEvent(new Event("online")))
  fireEvent.click(await screen.findByRole("button", { name: discard }))
  await waitFor(async () => expect(await moves.read(local)).toBeNull())
  expect((await replica.read(local))?.snapshot).toEqual(fresh)
  await waitFor(() => expect(screen.queryByText("Folder move needs attention")).toBeNull())
  online.mockReturnValue(false)
  act(() => window.dispatchEvent(new Event("offline")))
  fireEvent.click(await screen.findByRole("button", { name: "Open note Plain" }))
  await screen.findByRole("option", { name: "Updated (" + target.id + ")" })
})


it("retains an accepted folder move in drain-only mode and keeps ordinary Markdown after the journal drains", async () => {
  const { local, source, target, note, replica, moves, open } = await mover("owner")
  const reader = open(source.id)
  fireEvent.click(await screen.findByRole("button", { name: "Open note Plain" }))
  fireEvent.change(await screen.findByRole("combobox", { name: "Destination folder" }), { target: { value: target.id } })
  fireEvent.click(screen.getByRole("button", { name: "Save folder move" }))
  await screen.findByText("Folder move pending")
  const accepted = await moves.read(local)
  if (!accepted) throw Error("No accepted journal row")
  reader.unmount()

  vi.stubEnv("VITE_DIM0_NEW_OFFLINE_FOLDER_MOVES", "0")
  open(target.id)
  await screen.findByText("Folder move pending")
  expect(await moves.read(local)).toEqual(accepted)
  fireEvent.click(await screen.findByRole("button", { name: "Open note Plain" }))
  expect(screen.queryByRole("button", { name: "Edit offline Markdown" })).toBeNull()

  // Model the existing replayer acknowledging the same command, not a second Move.
  const attempted = await moves.markAttempt(accepted)
  expect(attempted).toEqual({ ...accepted, state: "attempted" })
  await moves.acknowledge(attempted, {
    id: note.id, version: 2, parent_id: target.id, updatedBy: local.accountId,
  })
  act(() => notifyOfflineReparent(local, true))
  await screen.findByText("Depending on the note, you can edit its text, title, position or size.")
  expect(await moves.read(local)).toBeNull()
  expect((await replica.read(local))?.snapshot.entities.find(row => row.id === note.id)?.payload.parentId).toBe(target.id)
  fireEvent.click(await screen.findByRole("button", { name: "Open note Plain" }))
  expect(screen.queryByRole("combobox", { name: "Destination folder" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Save folder move" })).toBeNull()
  fireEvent.click(await screen.findByRole("button", { name: "Edit offline Markdown" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Offline Markdown draft" }), { target: { value: "Normal draft in drain-only mode" } })
  fireEvent.click(screen.getByRole("button", { name: "Save offline draft" }))
  await screen.findByText("Normal draft in drain-only mode")
  const outbox = new JazzNoteOutbox(db!)
  expect(await outbox.list(local)).toMatchObject([{ entityId: note.id, patch: { content_markdown: "Normal draft in drain-only mode" } }])
  expect(await moves.read(local)).toBeNull()
})

it("rechecks the folder-move admission immediately before the journal put", async () => {
  const { local, source, target, moves, open } = await mover("owner")
  const enqueue = JazzOfflineReparentJournal.prototype.enqueue
  const commitGate = vi.fn()
  vi.spyOn(JazzOfflineReparentJournal.prototype, "enqueue").mockImplementation(function (
    this: JazzOfflineReparentJournal, record, id, parent, beforeCommit,
  ) {
    return enqueue.call(this, record, id, parent, () => {
      commitGate()
      vi.stubEnv("VITE_DIM0_NEW_OFFLINE_FOLDER_MOVES", "0")
      beforeCommit?.()
    })
  })
  open(source.id)
  fireEvent.click(await screen.findByRole("button", { name: "Open note Plain" }))
  fireEvent.change(await screen.findByRole("combobox", { name: "Destination folder" }), { target: { value: target.id } })
  fireEvent.click(screen.getByRole("button", { name: "Save folder move" }))
  await screen.findByText("Could not update the folder move. Reopen this board.")
  expect(commitGate).toHaveBeenCalledTimes(1)
  expect(await moves.read(local)).toBeNull()
})
