import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { asNodeId, createCanvasStore } from "@canvas-harness/core"
import { useViewportPersistence } from "./use-viewport-persistence"
import { loadViewport, saveViewport, viewportScopeKey } from "./viewport-storage"
import { useBoardAppStore } from "../store/board-app-store"

describe("overview camera persistence", () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const key = viewportScopeKey("fixture", null)

  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
    vi.stubGlobal("ResizeObserver", class {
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
})
