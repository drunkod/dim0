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

const boardId = "board-a"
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
})
