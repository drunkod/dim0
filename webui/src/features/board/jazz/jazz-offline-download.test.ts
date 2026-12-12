import { createHash } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { InMemoryEngine } from "@/features/board/persist/local/in-memory-engine"
import { createLocalStores, getLocalStores } from "@/features/local-stores"
import { JazzCanvasApiError, loadJazzCanvas, type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { currentJazzIdentity } from "./jazz-auth-client"
import { getJazzBoardTitle } from "./jazz-board-title"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { rememberVerifiedOfflineIdentity, forgetOfflineIdentity } from "./jazz-offline-identity"
import { downloadJazzOfflineBoard } from "./jazz-offline-download"

vi.mock("./jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))
vi.mock("./jazz-canvas-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./jazz-canvas-api")>()),
  loadJazzCanvas: vi.fn(),
}))
vi.mock("./jazz-board-title", async (importOriginal) => ({ ...(await importOriginal<typeof import("./jazz-board-title")>()), getJazzBoardTitle: vi.fn() }))
vi.mock("@/features/local-stores", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/local-stores")>()
  return { ...actual, getLocalStores: vi.fn() }
})

const boardId = "12345678-1234-4123-8123-123456789abc"
const identity = { id: "subject-a", accountId: "account-a", name: "Account A" }
const scope = { subjectId: identity.id, accountId: identity.accountId, boardId }
const entity = (id: string, parentId: string | null) => ({
  id, boardId, kind: "node" as const, version: 1, updatedBy: identity.accountId,
  payload: { id, graphUid: boardId, type: "note", parentId },
})
const snapshot: JazzCanvasSnapshot = {
  board_id: boardId, role: "owner", entities: [entity("root", null), entity("child", "root")],
}

describe("downloadJazzOfflineBoard", () => {
  let engine: InMemoryEngine

  beforeEach(() => {
    const storage = new Map<string,string>()
    vi.stubGlobal("localStorage", {
      getItem: (key:string)=>storage.get(key)??null,
      setItem: (key:string,value:string)=>storage.set(key,value),
      removeItem: (key:string)=>storage.delete(key),
    })
    engine = new InMemoryEngine()
    rememberVerifiedOfflineIdentity(scope)
    vi.clearAllMocks()
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(getJazzBoardTitle).mockResolvedValue({ board_id: boardId, title: "Board A", version: 1, origin: "user" })
    vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot)
  })

  afterEach(() => {
    forgetOfflineIdentity()
    engine.close()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("saves and returns the complete root and child snapshot", async () => {
    const result = await downloadJazzOfflineBoard(boardId)
    expect(result.snapshot).toEqual(snapshot)
    expect(result.snapshot.entities.map((item) => item.payload.parentId)).toEqual([null, "root"])
    expect(currentJazzIdentity).toHaveBeenCalledTimes(2)
    expect(loadJazzCanvas).toHaveBeenCalledWith(boardId)
    expect(getJazzBoardTitle).toHaveBeenCalledWith(boardId)
  })

  it.each(["newer", "denied", "unavailable", "another board"] as const)(
    "prevents stale refresh publication after %s", async (outcome) => {
      const replica = new JazzOfflineReplica(engine)
      await replica.save(scope, "Previous", snapshot)
      const previous = await replica.read(scope)
      let release!: (value: JazzCanvasSnapshot) => void
      let notify!: () => void
      const slow = new Promise<JazzCanvasSnapshot>((resolve) => { release = resolve })
      const started = new Promise<void>((resolve) => { notify = resolve })
      vi.mocked(loadJazzCanvas).mockImplementationOnce(() => {
        notify()
        return slow
      })
      const old = downloadJazzOfflineBoard(boardId)
      await started

      const other = outcome === "another board"
      const target = other ? "another-board" : boardId
      const fresh = {
        ...snapshot, board_id: target,
        entities: snapshot.entities.map((row) => ({
          ...row, version: 3, boardId: target, payload: { ...row.payload, graphUid: target },
        })),
      }
      if (outcome === "denied" || outcome === "unavailable") {
        const error = outcome === "denied" ? new JazzCanvasApiError(403, "load") : new Error("network down")
        vi.mocked(loadJazzCanvas).mockRejectedValueOnce(error)
        await expect(downloadJazzOfflineBoard(target)).rejects.toBe(error)
      } else {
        vi.mocked(loadJazzCanvas).mockResolvedValueOnce(fresh)
        vi.mocked(getJazzBoardTitle).mockResolvedValueOnce({ board_id: target, title: "Fresh", version: 3, origin: "user" })
        await downloadJazzOfflineBoard(target)
      }

      release({ ...snapshot, entities: snapshot.entities.map((row) => ({ ...row, version: 2 })) })
      if (other) {
        expect((await old).snapshot.entities[0].version).toBe(2)
      } else {
        await expect(old).rejects.toThrow("superseded")
      }
      const result = await replica.read({ ...scope, boardId: target })
      if (outcome === "denied") expect(result).toBeNull()
      else if (outcome === "unavailable") expect(result).toEqual(previous)
      else expect(result?.snapshot).toEqual(fresh)
    },
  )

  it("keeps the previous usable copy after a failed refresh", async () => {
    const replica = new JazzOfflineReplica(engine)
    await replica.save(scope, "Previous", snapshot)
    vi.mocked(loadJazzCanvas).mockRejectedValue(new Error("network down"))
    await expect(downloadJazzOfflineBoard(boardId)).rejects.toThrow("network down")
    expect((await replica.read(scope))?.title).toBe("Previous")
  })

  it("preserves the previous snapshot when refresh exceeds the device limit", async () => {
    const replica = new JazzOfflineReplica(engine)
    await replica.save(scope, "Previous", snapshot)
    const previous = await replica.read(scope)
    vi.mocked(loadJazzCanvas).mockResolvedValue({
      ...snapshot,
      entities: [{ ...snapshot.entities[0], payload: {
        ...snapshot.entities[0].payload, content: { markdown: "x".repeat(8 * 1024 * 1024 + 1) },
      } }],
    })
    await expect(downloadJazzOfflineBoard(boardId)).rejects.toThrow("device limit")
    expect(await replica.read(scope)).toEqual(previous)
  })

  it("does not save when identity changes during fetch", async () => {
    vi.mocked(currentJazzIdentity).mockResolvedValueOnce(identity).mockResolvedValueOnce({ ...identity, id: "subject-b" })
    await expect(downloadJazzOfflineBoard(boardId)).rejects.toThrow("identity changed")
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
  })

  it("removes the revoked account copy after denied access", async () => {
    const replica = new JazzOfflineReplica(engine)
    await replica.save(scope, "Revoked", snapshot)
    vi.mocked(loadJazzCanvas).mockRejectedValue(new JazzCanvasApiError(403, "load"))
    await expect(downloadJazzOfflineBoard(boardId)).rejects.toBeInstanceOf(JazzCanvasApiError)
    expect(await replica.read(scope)).toBeNull()
  })

  const pngBytes=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64")
  const jpegBytes=Buffer.from([255,216,255,1,2,3])
  const asset=(bytes:Buffer,mime:string)=>{
    const sha256=createHash("sha256").update(bytes).digest("hex"),hex=createHash("sha256").update("dim0.canvas-asset.v1:"+boardId+":"+sha256).digest("hex").slice(0,32).split("")
    hex[12]="5";hex[16]=((parseInt(hex[16],16)&3)|8).toString(16)
    const raw=hex.join(""),assetId=[raw.slice(0,8),raw.slice(8,12),raw.slice(12,16),raw.slice(16,20),raw.slice(20)].join("-")
    return {assetId,bytes,mime,url:"/patchboard-private/api/assets?board_id="+boardId+"&asset_id="+assetId}
  }
  const images=[asset(pngBytes,"image/png"),asset(jpegBytes,"image/jpeg")].sort((a,b)=>a.assetId.localeCompare(b.assetId))
  const withImage=(id:string,parentId:string|null,url:string)=>({...entity(id,parentId),payload:{...entity(id,parentId).payload,style:{type:"image"},properties:{imageUrl:{type:"image",image:{url}}}}})
  const imageSnapshot:JazzCanvasSnapshot={...snapshot,entities:[...snapshot.entities,withImage("nested","root",images[0].url),withImage("root-image",null,images[1].url),withImage("duplicate",null,images[0].url)]}
  const response=(image:typeof images[number])=>new Response(Uint8Array.from(image.bytes),{status:200,headers:{"content-type":image.mime,"content-length":String(image.bytes.length)}})
  const download=()=>vi.fn(async (path:string)=>{
    const item=images.find(image=>image.url===path)
    if(!item)throw new Error("Unexpected image URL")
    return response(item)
  })
  it("downloads nested and root assets once each and saves exact bytes",async()=>{
    vi.mocked(loadJazzCanvas).mockResolvedValue(imageSnapshot)
    const fetch=download();vi.stubGlobal("fetch",fetch)
    const result=await downloadJazzOfflineBoard(boardId)
    expect(result.assets?.map(a=>[a.assetId,a.base64])).toEqual(images.map(a=>[a.assetId,a.bytes.toString("base64")]))
    expect(fetch).toHaveBeenCalledTimes(2)
    for(const item of images)expect(fetch).toHaveBeenCalledWith(item.url,{method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error"})
  })
  it("rejects foreign or malformed references before any asset fetch",async()=>{
    for(const url of [images[0].url.replace(boardId,"12345678-1234-4123-8123-000000000000"),"https://other.invalid"+images[0].url,images[0].url+"&extra=1"]){
      const fetch=vi.fn();vi.stubGlobal("fetch",fetch)
      vi.mocked(loadJazzCanvas).mockResolvedValue({...snapshot,entities:[withImage("invalid",null,url)]})
      await expect(downloadJazzOfflineBoard(boardId)).rejects.toThrow("foreign-board")
      expect(fetch).not.toHaveBeenCalled()
    }
  })
  it("preserves complete prior bytes when second image refresh fails",async()=>{
    vi.mocked(loadJazzCanvas).mockResolvedValue(imageSnapshot)
    vi.stubGlobal("fetch",download())
    const prior=await downloadJazzOfflineBoard(boardId)
    const fetch=vi.fn().mockResolvedValueOnce(response(images[0])).mockResolvedValueOnce(new Response("failure",{status:503}))
    vi.stubGlobal("fetch",fetch)
    await expect(downloadJazzOfflineBoard(boardId)).rejects.toThrow("503")
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(await new JazzOfflineReplica(engine).read(scope)).toEqual(prior)
  })
  it("removes complete cached bytes after denied asset access",async()=>{
    vi.mocked(loadJazzCanvas).mockResolvedValue(imageSnapshot)
    vi.stubGlobal("fetch",download());await downloadJazzOfflineBoard(boardId)
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response("denied",{status:403})))
    await expect(downloadJazzOfflineBoard(boardId)).rejects.toMatchObject({status:403})
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
  })
  it("never publishes when verified identity changes after asset fetch",async()=>{
    vi.mocked(loadJazzCanvas).mockResolvedValue(imageSnapshot)
    vi.stubGlobal("fetch",download())
    vi.mocked(currentJazzIdentity).mockResolvedValueOnce(identity).mockResolvedValueOnce({...identity,id:"other"})
    await expect(downloadJazzOfflineBoard(boardId)).rejects.toThrow("identity changed")
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
  })
  it("rejects a response with different bytes for the same asset ID",async()=>{
    vi.mocked(loadJazzCanvas).mockResolvedValue(imageSnapshot)
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(Uint8Array.from([137,80,78,71,13,10,26,10,0]),{headers:{"content-type":"image/png"}})))
    await expect(downloadJazzOfflineBoard(boardId)).rejects.toThrow("Invalid offline image asset")
    expect(await new JazzOfflineReplica(engine).read(scope)).toBeNull()
  })
})
