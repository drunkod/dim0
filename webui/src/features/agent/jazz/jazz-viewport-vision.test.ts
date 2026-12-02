import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import type { CanvasStore } from "@canvas-harness/core"
const {capture,boardCapture,storeRef}=vi.hoisted(()=>({capture:vi.fn(),boardCapture:vi.fn(),storeRef:vi.fn()}))
vi.mock("../local/capture-board-image",()=>({captureBoardImage:capture}))
vi.mock("@/features/board/harness/board-capture-ref",()=>({getBoardCaptureRef:boardCapture}))
vi.mock("@/features/board/harness/canvas-store-ref",()=>({getCanvasStoreRef:storeRef}))
import { captureJazzViewportImage } from "./jazz-viewport-vision"
import { jazzPublicModelCatalog } from "./jazz-model-catalog"
const store={getAllNodes:()=>[{}]} as unknown as CanvasStore
const fn=()=>Promise.resolve(null)
const png={url:"data:image/png;base64,AAAA"}
const verify=vi.fn<()=>Promise<void>>()
const route=jazzPublicModelCatalog.find(m=>m.vision&&m.routes.some(r=>r.via==="openai"))!.routes.find(r=>r.via==="openai")!
const run=(enabled=true,model=route.model)=>captureJazzViewportImage(store,"openai",model,enabled,verify)
describe("Jazz optional viewport capture",()=>{
  beforeEach(()=>{capture.mockReset().mockResolvedValue([png]);boardCapture.mockReset().mockReturnValue(fn);storeRef.mockReset().mockReturnValue(store);verify.mockReset().mockResolvedValue(undefined)})
  afterEach(()=>vi.useRealTimers())
  it("uses the exact provider route only on opt-in",async()=>{
    expect(await run(false)).toBeUndefined()
    expect(await run(true,"unknown")).toBeUndefined()
    expect(capture).not.toHaveBeenCalled()
    expect(await run()).toEqual([png])
    expect(verify).toHaveBeenCalledTimes(2)
  })
  it("skips an empty board and a text-only route",async()=>{
    expect(await captureJazzViewportImage({getAllNodes:()=>[]} as unknown as CanvasStore,"openai",route.model,true,verify)).toBeUndefined()
    const text=jazzPublicModelCatalog.find(m=>!m.vision&&m.routes.some(r=>r.via==="openai"))?.routes.find(r=>r.via==="openai")
    if(text)expect(await run(true,text.model)).toBeUndefined()
    expect(capture).not.toHaveBeenCalled()
  })
  it("degrades on failed, malformed, oversized or timed out capture",async()=>{
    capture.mockRejectedValueOnce(new Error("capture failed"))
    expect(await run()).toBeUndefined()
    capture.mockResolvedValueOnce([{url:"https://example.test/unsafe"}])
    expect(await run()).toBeUndefined()
    capture.mockResolvedValueOnce([{url:"data:image/png;base64,"+"A".repeat(4*1024*1024)}])
    expect(await run()).toBeUndefined()
    vi.useFakeTimers()
    capture.mockImplementationOnce(()=>new Promise(()=>{}))
    const result=run()
    await vi.advanceTimersByTimeAsync(3001)
    expect(await result).toBeUndefined()
  })
  it("rejects account change and discards replaced viewport",async()=>{
    verify.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("scope changed"))
    await expect(run()).rejects.toThrow("scope changed")
    boardCapture.mockReturnValueOnce(fn).mockReturnValueOnce(()=>Promise.resolve(null))
    expect(await run()).toBeUndefined()
  })
})
