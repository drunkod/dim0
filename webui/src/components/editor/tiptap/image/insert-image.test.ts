import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Editor } from "@tiptap/core"
import { downscaleImage } from "@/features/board/components/flow/utils/downscale-image"
import { uploadImage } from "@/features/board/api/upload-image"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { insertImageFromFile } from "./insert-image"
import { primeImageCache } from "./image-cache"

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }))
vi.mock("@/features/board/components/flow/utils/downscale-image", () => ({ downscaleImage: vi.fn() }))
vi.mock("@/features/board/api/upload-image", () => ({ uploadImage: vi.fn() }))
vi.mock("@/features/board/jazz/jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))
vi.mock("@/features/board/harness/store/board-app-store", () => ({
  useBoardAppStore: { getState: () => ({ boardId: "fixture-board", rootId: null, canEdit: true }) },
}))
vi.mock("@/store", () => ({ useAppStore: { getState: () => ({ userId: "fixture" }) } }))
vi.mock("./image-cache", () => ({ primeImageCache: vi.fn() }))

describe("original image attachment boundary", () => {
  const chain = vi.fn()
  const editor = { isEditable: true, isDestroyed: false, chain } as unknown as Editor

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
    window.history.replaceState({}, "", "/boards/fixture-board")
    vi.mocked(currentJazzIdentity).mockResolvedValue({ id: "subject", accountId: "account", name: "Fixture" })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    window.history.replaceState({}, "", "/")
  })

  it("does not interpret PDF ingestion as arbitrary image attachment insertion", async () => {
    const file = new File(["%PDF-1.7"], "research.pdf", { type: "application/pdf" })
    expect(await insertImageFromFile(editor, file)).toBe(false)
    expect(downscaleImage).not.toHaveBeenCalled()
    expect(uploadImage).not.toHaveBeenCalled()
    expect(chain).not.toHaveBeenCalled()
  })

  it("inserts a local-only image as a data URL without Jazz identity or network mode", async () => {
    window.history.replaceState({}, "", "/local/fixture-board")
    const file = new File(["fixture"], "fixture.png", { type: "image/png" })
    const dataUrl = "data:image/png;base64,Zml4dHVyZQ=="
    vi.mocked(downscaleImage).mockResolvedValue({ blob: file, width: 1, height: 1, mimeType: "image/png" })
    vi.mocked(uploadImage).mockResolvedValue({ dataUrl, filePath: dataUrl })
    const run = vi.fn(() => true)
    const insertContentAt = vi.fn(() => ({ run }))
    const focus = vi.fn(() => ({ insertContentAt }))
    chain.mockReturnValue({ focus })
    expect(await insertImageFromFile(editor, file, 3)).toBe(true)
    expect(uploadImage).toHaveBeenCalledWith(file, "fixture.png", { mode: "local", boardId: undefined })
    expect(currentJazzIdentity).not.toHaveBeenCalled()
    expect(primeImageCache).toHaveBeenCalledWith(dataUrl, dataUrl)
    expect(insertContentAt).toHaveBeenCalledWith(3, { type: "image", attrs: { src: dataUrl, alt: "fixture" } })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it("checks original identity after preparation and never uploads for a replacement account", async () => {
    const file = new File(["fixture"],"fixture.png",{type:"image/png"})
    vi.mocked(downscaleImage).mockImplementationOnce(async()=>{
      vi.mocked(currentJazzIdentity).mockResolvedValue({id:"replacement",accountId:"other",name:"Other"})
      return {blob:file,width:1,height:1,mimeType:"image/png"}
    })
    expect(await insertImageFromFile(editor,file,3)).toBe(false)
    expect(uploadImage).not.toHaveBeenCalled()
    expect(chain).not.toHaveBeenCalled()
  })

  it("discards a committed old-account result before inserting a Sheet reference",async()=>{
    const file=new File(["fixture"],"fixture.png",{type:"image/png"})
    vi.mocked(downscaleImage).mockResolvedValue({blob:file,width:1,height:1,mimeType:"image/png"})
    vi.mocked(uploadImage).mockImplementationOnce(async()=>{
      vi.mocked(currentJazzIdentity).mockResolvedValue({id:"replacement",accountId:"other",name:"Other"})
      return {dataUrl:"/patchboard-private/api/assets?board_id=fixture-board&asset_id=fixture",filePath:"old"}
    })
    expect(await insertImageFromFile(editor,file,3)).toBe(false)
    expect(uploadImage).toHaveBeenCalledWith(file,"fixture.png",{mode:"jazz",boardId:"fixture-board",identity:{id:"subject",accountId:"account"}})
    expect(chain).not.toHaveBeenCalled()
  })

  it("inserts the canonical URL only for the captured account",async()=>{
    const file=new File(["fixture"],"fixture.png",{type:"image/png"})
    const url="/patchboard-private/api/assets?board_id=fixture-board&asset_id=fixture"
    vi.mocked(downscaleImage).mockResolvedValue({blob:file,width:1,height:1,mimeType:"image/png"})
    vi.mocked(uploadImage).mockResolvedValue({dataUrl:url,filePath:url})
    const run=vi.fn(()=>true),insertContentAt=vi.fn(()=>({run}))
    chain.mockReturnValue({focus:()=>({insertContentAt})})
    expect(await insertImageFromFile(editor,file,3)).toBe(true)
    expect(insertContentAt).toHaveBeenCalledWith(3,{type:"image",attrs:{src:url,alt:"fixture"}})
    expect(primeImageCache).not.toHaveBeenCalled()
  })

  it("does not insert an image reference when the Jazz upload fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const file = new File(["fixture"], "fixture.png", { type: "image/png" })
    vi.mocked(downscaleImage).mockResolvedValue({ blob: file, width: 1, height: 1, mimeType: "image/png" })
    vi.mocked(uploadImage).mockRejectedValue(new Error("Upload unavailable"))
    expect(await insertImageFromFile(editor, file)).toBe(false)
    expect(uploadImage).toHaveBeenCalledWith(file, "fixture.png", { mode: "jazz", boardId: "fixture-board", identity:{id:"subject",accountId:"account"} })
    expect(chain).not.toHaveBeenCalled()
  })
})
