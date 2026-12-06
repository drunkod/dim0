import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import type { NodeViewProps } from "@tiptap/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ImageNodeView } from "./image-node-view"
import { ImageStorageModeContext, type ImageStorageMode } from "./image-storage-mode"
import { apiFetch } from "@/api"
import { primeImageCache } from "./image-cache"
import type { ReactNode } from "react"

vi.mock("@/api",()=>({apiFetch:vi.fn()}))
vi.mock("@tiptap/react",()=>({NodeViewWrapper:({children}:{children:ReactNode})=><span>{children}</span>}))
const fixture=(mode:ImageStorageMode,src:string)=><ImageStorageModeContext.Provider value={mode}>
  <ImageNodeView {...({node:{attrs:{src,alt:"fixture"}}} as unknown as NodeViewProps)}/>
</ImageStorageModeContext.Provider>
const canonical="/patchboard-private/api/assets?board_id=123e4567-e89b-42d3-a456-426614174000&asset_id=223e4567-e89b-42d3-a456-426614174000"
const data="data:image/png;base64,Zm9v"
const old="file://wave109-old.png"
afterEach(()=>{cleanup();vi.clearAllMocks()})

describe("Sheet image authority by editor mode",()=>{
  it("never resolves or uses a primed legacy cache in Jazz mode, preserves canonical/direct images",()=>{
    primeImageCache(old,data)
    const {rerender}=render(fixture("jazz",old))
    expect(screen.getByText("Image unavailable")).toBeTruthy()
    expect(screen.queryByRole("img")).toBeNull()
    expect(apiFetch).not.toHaveBeenCalled()
    for(const src of [canonical,data,"https://fixture.invalid/image.png","blob:synthetic"]){
      rerender(fixture("jazz",src))
      expect(screen.getByRole("img").getAttribute("src")).toBe(src)
    }
    rerender(fixture("jazz",old))
    expect(screen.getByText("Image unavailable")).toBeTruthy()
    expect(screen.queryByRole("img")).toBeNull()
    expect(apiFetch).not.toHaveBeenCalled()
  })
  it("keeps the existing non-Jazz resolver and prevents a pending result from entering Jazz rendering",async()=>{
    let finish!:(value:unknown)=>void
    vi.mocked(apiFetch).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
    const pending="file://wave109-pending.png"
    const {rerender}=render(fixture("legacy",pending))
    await waitFor(()=>expect(apiFetch).toHaveBeenCalledTimes(1))
    expect(apiFetch).toHaveBeenCalledWith({path:"/files",method:"GET",params:{filename:pending}})
    rerender(fixture("jazz",pending))
    expect(screen.getByText("Image unavailable")).toBeTruthy()
    await act(async()=>finish({data:{base64_url:data}}))
    expect(screen.queryByRole("img")).toBeNull()
    expect(screen.getByText("Image unavailable")).toBeTruthy()
    rerender(fixture("jazz",canonical))
    expect(screen.getByRole("img").getAttribute("src")).toBe(canonical)
    rerender(fixture("legacy",pending))
    await waitFor(()=>expect(screen.getByRole("img").getAttribute("src")).toBe(data))
    expect(apiFetch).toHaveBeenCalledTimes(1)
  })
  it("ignores an earlier source success or failure after switching to a new source",async()=>{
    let finish!:(value:unknown)=>void
    vi.mocked(apiFetch).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
    const {rerender}=render(fixture("legacy","file://wave109-source-a.png"))
    await waitFor(()=>expect(apiFetch).toHaveBeenCalledTimes(1))
    rerender(fixture("legacy",canonical))
    expect(screen.getByRole("img").getAttribute("src")).toBe(canonical)
    await act(async()=>finish({data:{base64_url:data}}))
    expect(screen.getByRole("img").getAttribute("src")).toBe(canonical)
    let reject!:(error:Error)=>void
    vi.mocked(apiFetch).mockImplementationOnce(()=>new Promise((_resolve,no)=>{reject=no}))
    rerender(fixture("legacy","file://wave109-source-b.png"))
    await waitFor(()=>expect(apiFetch).toHaveBeenCalledTimes(2))
    rerender(fixture("jazz","file://wave109-source-b.png"))
    await act(async()=>reject(Error("late resolver failure")))
    expect(screen.getByText("Image unavailable")).toBeTruthy()
    expect(screen.queryByRole("img")).toBeNull()
    expect(apiFetch).toHaveBeenCalledTimes(2)
  })
})
