import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { asNodeId, createCanvasStore } from "@canvas-harness/core"
import { setGenerationActive } from "./generation-barrier"
import { usePresentationMode } from "./use-presentation-mode"
import { useViewportPersistence } from "./use-viewport-persistence"
import { loadViewport, saveViewport, viewportScopeKey } from "./viewport-storage"
import { useBoardAppStore } from "../store/board-app-store"

describe("overview camera persistence", () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  let resize: () => void
  const key = viewportScopeKey("fixture", null)

  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback }
      observe() {}
      disconnect() {}
    })
    useBoardAppStore.setState({viewMode:"board", presentationMode:false, activeNodeSurface:null})
    host=document.createElement("div")
    document.body.append(host)
    vi.spyOn(host,"getBoundingClientRect").mockReturnValue(new DOMRect(0,0,430,756))
    root=createRoot(host)
  })
  afterEach(() => {
    act(()=>root.unmount())
    host.remove()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it("fits remote growth only in overview and clears a saved manual camera on explicit fit", () => {
    const store=createCanvasStore()
    let fit=()=>{}
    function Probe(){
      fit=useViewportPersistence(store,"fixture",null,true,{current:host}).fit
      return null
    }
    const add=(id:string,x:number,y:number)=>store.addNode({id:asNodeId(id),type:"rect",x,y,w:200,h:100,z:0,angle:0,groups:[]})
    const settle=()=>act(()=>{vi.advanceTimersByTime(250)})
    saveViewport(key,{x:10,y:20,z:0.9})
    act(()=>root.render(<Probe/>))
    act(()=>{add("one",0,0);add("two",1000,1000)})
    settle()
    expect(store.getCamera()).toEqual({x:10,y:20,z:0.9})
    act(()=>fit())
    settle()
    expect(store.getCamera().z).toBeLessThan(0.5)
    expect(loadViewport(key)).toBeNull()
    const before=store.getCamera()
    act(()=>add("three",2200,1800))
    settle()
    expect(store.getCamera().z).toBeLessThan(before.z)
    act(()=>store.setCamera({x:50,y:80,z:0.8}))
    settle()
    act(()=>add("four",3000,4000))
    settle()
    expect(store.getCamera()).toEqual({x:50,y:80,z:0.8})
    expect(loadViewport(key)).toEqual({x:50,y:80,z:0.8})
  })

  for (const editMidway of [false,true]) {
    it(`does not move the camera during an explicit generation (editing=${editMidway})`, () => {
      const store=createCanvasStore()
      const wrap={current:host}
      function Probe(){useViewportPersistence(store,"fixture",null,true,wrap);return null}
      const changes: unknown[]=[]
      store.subscribe("camera",camera=>changes.push({...camera}))
      act(()=>root.render(<Probe/>))
      act(()=>setGenerationActive(store,true))
      const add=(id:string,x:number)=>store.addNode({id:asNodeId(id),type:"rect",x,y:200,w:200,h:100,z:0,angle:0,groups:[]})
      act(()=>{add("one",0);vi.advanceTimersByTime(450)})
      if(editMidway){
        act(()=>store.beginEdit(asNodeId("one")))
        expect(store.getInteractionState().mode).toBe("editing")
      }
      act(()=>{add("two",1000);vi.advanceTimersByTime(450)})
      expect(changes).toHaveLength(0)
      act(()=>{setGenerationActive(store,false);vi.advanceTimersByTime(450)})
      expect(changes).toHaveLength(editMidway?0:1)
      if(editMidway)expect(loadViewport(key)).toEqual(store.getCamera())
      else expect(loadViewport(key)).toBeNull()
    })
  }

  for (const manual of [false,true]) {
    it(`preserves the pre-presentation mode across resize and remount (manual=${manual})`, () => {
      const store=createCanvasStore()
      const wrap={current:host}, renderer={current:null}
      const add=(id:string,x:number,type:"rect"|"frame"="rect")=>store.addNode({id:asNodeId(id),type,x,y:100,w:400,h:200,z:0,angle:0,groups:[]})
      function Probe(){
        const overview=useViewportPersistence(store,"fixture",null,true,wrap)
        usePresentationMode(store,wrap,renderer,overview.restorePresentation)
        return null
      }
      act(()=>{add("slide",0,"frame");add("far",1300);root.render(<Probe/>)})
      act(()=>vi.advanceTimersByTime(250))
      if(manual)act(()=>{store.setCamera({x:50,y:80,z:0.8});vi.advanceTimersByTime(250)})
      const before={...store.getCamera()}
      act(()=>useBoardAppStore.getState().setPresentationMode(true))
      act(()=>vi.advanceTimersByTime(250))
      expect(store.getCamera()).not.toEqual(before)
      act(()=>useBoardAppStore.getState().setPresentationMode(false))
      act(()=>vi.advanceTimersByTime(250))
      expect(store.getCamera()).toEqual(before)
      expect(loadViewport(key)).toEqual(manual?before:null)
      vi.mocked(host.getBoundingClientRect).mockReturnValue(new DOMRect(0,0,1192,756))
      act(()=>{resize();add("new",3000);vi.advanceTimersByTime(250)})
      const after={...store.getCamera()}
      if(manual)expect(after).toEqual(before)
      else expect(after).not.toEqual(before)
      act(()=>root.unmount())
      root=createRoot(host)
      store.setCamera({x:0,y:0,z:1})
      act(()=>root.render(<Probe/>))
      act(()=>vi.advanceTimersByTime(250))
      expect(store.getCamera()).toEqual(after)
      expect(loadViewport(key)).toEqual(manual?before:null)
    })
  }

})
