import { act, cleanup, renderHook } from "@testing-library/react"
import type { CanvasStore } from "@canvas-harness/core"
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest"
import { useHarnessAddImage } from "./use-add-image"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { downscaleImage } from "@/features/board/components/flow/utils/downscale-image"
import { uploadImage } from "@/features/board/api/upload-image"

const fixtures=vi.hoisted(()=>({board:{boardId:"fixture-board",rootId:null,canEdit:true},user:{userId:"legacy-user"}}))
vi.mock("sonner",()=>({toast:{error:vi.fn()}}))
vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
vi.mock("@/features/board/components/flow/utils/downscale-image",()=>({downscaleImage:vi.fn()}))
vi.mock("@/features/board/api/upload-image",()=>({uploadImage:vi.fn()}))
vi.mock("../store/board-app-store",()=>({useBoardAppStore:Object.assign((selector:(state:typeof fixtures.board)=>unknown)=>selector(fixtures.board),{getState:()=>fixtures.board})}))
vi.mock("@/store",()=>({useAppStore:Object.assign((selector:(state:typeof fixtures.user)=>unknown)=>selector(fixtures.user),{getState:()=>fixtures.user})}))
const addNode=vi.fn(()=> "image-id"),setSelection=vi.fn()
const store={addNode,setSelection} as unknown as CanvasStore
const a={id:"subject-a",accountId:"account-a",name:"A"},b={id:"subject-b",accountId:"account-b",name:"B"}
const url="/patchboard-private/api/assets?board_id=fixture-board&asset_id=fixture"
const file=new File(["image"],"fixture.png",{type:"image/png"})
const prepared={blob:file,width:640,height:480,mimeType:"image/png" as const}
const run=async()=>{const {result}=renderHook(()=>useHarnessAddImage(store,fixtures.board.boardId,null))
  let value=false
  await act(async()=>{value=await result.current(file)})
  return value
}
beforeEach(()=>{
  vi.clearAllMocks();vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
  window.history.replaceState({},"","/boards/fixture-board")
  vi.mocked(currentJazzIdentity).mockResolvedValue(a)
  vi.mocked(downscaleImage).mockResolvedValue(prepared)
  vi.mocked(uploadImage).mockResolvedValue({dataUrl:url,filePath:url})
})
afterEach(()=>{cleanup();vi.unstubAllEnvs();window.history.replaceState({},"","/")})
describe("board image captured identity",()=>{
  it("does not upload after account changes during downscale",async()=>{
    vi.mocked(downscaleImage).mockImplementationOnce(async()=>{vi.mocked(currentJazzIdentity).mockResolvedValue(b);return prepared})
    expect(await run()).toBe(false)
    expect(uploadImage).not.toHaveBeenCalled();expect(addNode).not.toHaveBeenCalled()
  })
  it("discards late receipt after account changes during upload",async()=>{
    vi.mocked(uploadImage).mockImplementationOnce(async()=>{vi.mocked(currentJazzIdentity).mockResolvedValue(b);return {dataUrl:url,filePath:url}})
    expect(await run()).toBe(false)
    expect(uploadImage).toHaveBeenCalledWith(file,"fixture.png",{mode:"jazz",boardId:"fixture-board",identity:{id:a.id,accountId:a.accountId}})
    expect(addNode).not.toHaveBeenCalled();expect(setSelection).not.toHaveBeenCalled()
  })
  it("inserts a canonical board image for the verified original identity",async()=>{
    expect(await run()).toBe(true)
    expect(uploadImage).toHaveBeenCalledWith(file,"fixture.png",{mode:"jazz",boardId:"fixture-board",identity:{id:a.id,accountId:a.accountId}})
    expect(addNode).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(addNode.mock.calls)).toContain(url)
    expect(setSelection).toHaveBeenCalledWith(["image-id"])
  })
  it("local insertion does not need Jazz identity",async()=>{
    window.history.replaceState({},"","/local/fixture-board")
    const data="data:image/png;base64,aW1hZ2U="
    vi.mocked(uploadImage).mockResolvedValue({dataUrl:data,filePath:data})
    expect(await run()).toBe(true)
    expect(currentJazzIdentity).not.toHaveBeenCalled()
    expect(uploadImage).toHaveBeenCalledWith(file,"fixture.png",{mode:"local",boardId:undefined})
    expect(JSON.stringify(addNode.mock.calls)).toContain(data)
  })
})
