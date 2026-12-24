import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { asNodeId, createCanvasStore, type Node } from "@canvas-harness/core"
import { CanvasProvider } from "@canvas-harness/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { bindConfirmedBoardProjection } from "../../view-data/confirmed-board"
import type { JazzCanvasRecord } from "../../jazz/jazz-canvas-api"
import { HarnessWrapRefCtx } from "../canvas/wrap-ref-context"
import { useBoardAppStore } from "../store/board-app-store"
import { AppletFitControl } from "./applet-fit-control"

const board = "11111111-1111-4111-8111-111111111111", id = (n: number) => n.toString(16).padStart(32, "0")
const applet = id(1), content = id(2)
const source = '<Widget data={{communityPage:true}}><div>Source only</div></Widget>'
const manifest = JSON.stringify({template:"cards",blocks:[{blockId:"one",entityId:content,fields:["title","text"]}]})
function row(n: number, styleType: string, label: string, text: string, version = 1): JazzCanvasRecord {
  return { id:id(n), boardId:board, kind:"node", version, updatedBy:"organizer",
    payload:{id:id(n),type:"note",graphUid:board,version,style:{type:styleType},label:{markdown:label},content:{markdown:text}} }
}

type Role = "owner" | "viewer"
function fixture(role: Role, allow = true, width = 320, flags: { hidden?: boolean; otherBoard?: boolean; stale?: boolean } = {}) {
  const store = createCanvasStore()
  const data = {graphUid:flags.otherBoard ? "other" : board, version:flags.stale ? 2 : 1}
  const node: Node = {id:asNodeId(applet),type:"applet",content:source,data,x:0,y:0,w:720,h:440,z:0,angle:0,groups:[],hidden:flags.hidden}
  store.addNode(node)
  store.setSelection([node.id])
  useBoardAppStore.getState().setBoardScope({boardId:board})
  useBoardAppStore.setState({boardRole:role,canEdit:role==="owner",boardVisibility:"private"})
  const owner=bindConfirmedBoardProjection(store,{boardId:board,rootId:null},()=>true)
  const publish=(text: string, version: number) => owner.publish({board_id:board,role,entities:[
    row(1,"applet","Shared preview",source),row(2,"text","First item",text,version),
    row(3,"text","DIM0 Community Page",manifest),
  ]},"confirmed-account")
  publish("First contents",1)
  const host=document.createElement("div")
  vi.spyOn(host,"getBoundingClientRect").mockReturnValue(new DOMRect(0,0,width,720))
  const element = <CanvasProvider store={store}><HarnessWrapRefCtx.Provider value={{current:host}}>
    <AppletFitControl allowFullAppletPreview={allow}/>
  </HarnessWrapRefCtx.Provider></CanvasProvider>
  render(element)
  return {store,owner,publish,node}
}
afterEach(()=>{cleanup();useBoardAppStore.getState().setBoardScope({});clearAccountLocale();vi.unstubAllGlobals();vi.restoreAllMocks()})

describe("selected Community Applet reading view",()=>{
  it.each(["viewer","owner"] as const)("opens the same confirmed shared records for %s without camera, selection, editor, JSX, or network",async role=>{
    const fetch=vi.fn();vi.stubGlobal("fetch",fetch)
    const {store,publish}=fixture(role)
    const before=structuredClone(store.getAllNodes()),selection=store.getSelection(),camera=store.getCamera()
    const trigger=screen.getByRole("button",{name:"Read full preview"})
    trigger.focus();fireEvent.click(trigger)
    const dialog=await screen.findByRole("dialog",{name:"Participant page preview"})
    const record=within(dialog).getByText("First contents").closest("li")
    expect(record?.dataset.entityId).toBe(content);expect(record?.dataset.entityVersion).toBe("1")
    expect(dialog.querySelector("section")?.dataset.appletId).toBe(applet)
    expect(dialog.querySelector("section")?.dataset.communityPage).toBe("full")
    expect(within(dialog).queryByText("Source only")).toBeNull()
    expect(within(dialog).queryByRole("tab",{name:"Source"})).toBeNull()
    await waitFor(()=>expect(dialog.contains(document.activeElement)).toBe(true))
    act(()=>publish("New contents",2))
    expect(within(dialog).getByText("New contents").closest("li")).toBe(record)
    expect(record?.dataset.entityVersion).toBe("2")
    fireEvent.click(within(dialog).getByRole("button",{name:"Close"}))
    await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(()=>expect(document.activeElement).toBe(trigger))
    expect(store.getAllNodes()).toEqual(before);expect(store.getSelection()).toEqual(selection);expect(store.getCamera()).toEqual(camera)
    expect(useBoardAppStore.getState().activeNodeSurface).toBeNull();expect(fetch).not.toHaveBeenCalled()
  })
  it.each([{hidden:true},{otherBoard:true},{stale:true}])("withholds the action for a non-current selection: %j",flags=>{
    fixture("viewer",true,320,flags)
    expect(screen.queryByRole("button",{name:"Read full preview"})).toBeNull()
  })
  it("stays off outside the existing Community Page host",()=>{
    fixture("viewer",false)
    expect(screen.queryByRole("button",{name:"Read full preview"})).toBeNull()
    expect(screen.getByRole("button",{name:"Fit Applet"})).toBeTruthy()
  })
  it.each(["cleared","role","scope","selection"] as const)("closes and removes the reading view when its %s binding is lost",async reason=>{
    const {store,owner}=fixture("viewer")
    act(()=>applyAccountLocale("ru",1,localeSessionEpoch()))
    fireEvent.click(screen.getByRole("button",{name:"Читать предпросмотр целиком"}))
    expect(await screen.findByRole("dialog",{name:"Предпросмотр страницы участника"})).toBeTruthy()
    act(()=>{if(reason==="cleared")owner.clear();else if(reason==="role")useBoardAppStore.getState().setBoardRole(null);
      else if(reason==="scope")useBoardAppStore.getState().setBoardScope({boardId:"other"});else store.setSelection([])})
    await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull())
    expect(screen.queryByRole("button",{name:"Читать предпросмотр целиком"})).toBeNull()
  })
})
