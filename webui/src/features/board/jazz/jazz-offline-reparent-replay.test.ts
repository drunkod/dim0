import { createHash } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createLocalStores, getLocalStores } from "@/features/local-stores"
import { engineCases } from "@/test/engines"
import type { StorageEngine } from "../persist/local/engine"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError, loadJazzCanvas, type JazzCanvasRecord, type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { forgetOfflineIdentity, rememberVerifiedOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { JazzOfflineReparentJournal, type ReparentEntry } from "./jazz-offline-reparent-journal"
import { replayOfflineReparent } from "./jazz-offline-reparent-replay"


vi.mock("./jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))
vi.mock("./jazz-canvas-api", async original => ({
  ...(await original<typeof import("./jazz-canvas-api")>()), loadJazzCanvas: vi.fn(),
}))
vi.mock("@/features/local-stores", async original => ({
  ...(await original<typeof import("@/features/local-stores")>()), getLocalStores: vi.fn(),
}))


const identity = { id: "subject", accountId: crypto.randomUUID(), name: "Editor" }
const scope = { subjectId: identity.id, accountId: identity.accountId, boardId: crypto.randomUUID() }
const source = crypto.randomUUID(), target = crypto.randomUUID(), note = crypto.randomUUID()
const node = (id: string, version: number, parentId?: string): JazzCanvasRecord => ({
  id, kind: "node", version, boardId: scope.boardId, updatedBy: "owner",
  payload: {
    id, version, graphUid: scope.boardId, type: "note",
    style: { type: parentId ? "text" : "folder" }, label: { markdown: "Same label" },
    ...(parentId ? { parentId, content: { markdown: "Keep me" } } : {}),
  },
})
const board: JazzCanvasSnapshot = {
  board_id: scope.boardId, role: "member", entities: [node(source, 2), node(target, 4), node(note, 6, source)],
}


/** Independent server batch identity, not the client helper under test. */
function receipt(row: ReparentEntry, replayed = false) {
  const b = createHash("sha256").update(["dim0:canvas-batch:receipt:v1", row.boardId, row.accountId, row.requestId].join("\0"))
    .digest().subarray(0, 16)
  b[6] = (b[6] & 15) | 80
  b[8] = (b[8] & 63) | 128
  const receiptId = b.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, "$1-$2-$3-$4-$5")
  return {
    request_id: row.requestId, receiptId, replayed,
    entities: [{ id: note, version: 7, updatedBy: scope.accountId, parent_id: target }],
  }
}


for (const { label, make } of engineCases) describe("offline folder replay / " + label, () => {
  const post = vi.fn<typeof fetch>()
  let engine: StorageEngine, journal: JazzOfflineReparentJournal, saved: ReparentEntry
  const replica = () => new JazzOfflineReplica(engine)
  const install = (db: StorageEngine) => {
    engine = db
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    journal = new JazzOfflineReparentJournal(engine)
  }

  beforeEach(async () => {
    vi.resetAllMocks()
    const storage = new Map<string, string>()
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    })
    vi.stubGlobal("fetch", post)
    rememberVerifiedOfflineIdentity(scope)
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    vi.mocked(loadJazzCanvas).mockResolvedValue(board)
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
    install(await make())
    await replica().save(scope, "Board", board)
    saved = await journal.enqueue((await replica().read(scope))!, note, target)
  })

  afterEach(() => {
    forgetOfflineIdentity()
    engine.close()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("reopens after a lost ACK, retries identical bytes and applies only one logical move", async () => {
    const accepted = new Set<string>()
    post.mockImplementation(async (_url, init) => {
      const current = await journal.read(scope)
      if (current?.state !== "attempted") throw new Error("Missing durable attempt")
      const key = String(init?.body)
      if (accepted.has(key)) return Response.json(receipt(saved, true))
      accepted.add(key)
      throw new TypeError("response lost after acceptance")
    })
    const run = replayOfflineReparent(scope)
    expect(replayOfflineReparent(scope)).toBe(run)
    expect(await run).toEqual({ attempted: true, synced: false })
    expect(post).toHaveBeenCalledTimes(1)
    if (engine instanceof IndexedDbEngine) {
      engine.close()
      install(await IndexedDbEngine.open())
    }
    expect(await journal.read(scope)).toEqual({ ...saved, state: "attempted" })
    expect((await replica().read(scope))?.snapshot).toEqual(board)
    vi.mocked(loadJazzCanvas).mockResolvedValue({ ...board, entities: [node(source, 3), node(target, 5), node(note, 9, source)] })
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: true, replayed: true })
    expect(accepted.size).toBe(1)
    expect(post.mock.calls).toEqual(Array(2).fill(["/patchboard-private/api/canvas/move", {
      method: "POST", credentials: "include", cache: "no-store", redirect: "error", body: saved.body,
      headers: {
        "Content-Type": "application/json", "X-Expected-Account-Id": scope.accountId,
        "X-Expected-Subject-Id": scope.subjectId,
      },
    }]))
    expect(loadJazzCanvas).toHaveBeenCalledWith(scope.boardId, scope.accountId)
    expect(await journal.read(scope)).toBeNull()
    expect((await replica().read(scope))?.snapshot.entities).toEqual([
      ...board.entities.slice(0, 2), { ...node(note, 7, target), updatedBy: scope.accountId },
    ])
    await replayOfflineReparent(scope)
    expect(post).toHaveBeenCalledTimes(2)
  })

  it("keeps an uncertain result and rejects mismatched receipt fields before settling", async () => {
    const valid = receipt(saved), [entity] = valid.entities
    const invalid = [
      { request_id: "other" }, { receiptId: crypto.randomUUID() }, { replayed: 1 }, { entities: [] },
      { entities: [entity, entity] },
      ...[{ id: source }, { updatedBy: "other" }, { parent_id: source }, { version: 8 }]
        .map(fields => ({ entities: [{ ...entity, ...fields }] })),
    ]
    post.mockResolvedValueOnce(Response.json({ retry_same_request_only: true }, { status: 503 }))
    for (const fields of invalid) post.mockResolvedValueOnce(Response.json({ ...valid, ...fields }))
    for (let i = 0; i <= invalid.length; i++) {
      expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: false })
      expect(await journal.read(scope)).toEqual({ ...saved, state: "attempted" })
      expect((await replica().read(scope))?.snapshot).toEqual(board)
    }
    post.mockResolvedValueOnce(Response.json(valid))
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: true, replayed: false })
    expect(new Set(post.mock.calls.map(([, options]) => options?.body))).toEqual(new Set([saved.body]))
  })

  it.each([400, 403, 404, 409])("retains conflict bytes on HTTP %i with no retry or rebase", async status => {
    post.mockResolvedValueOnce(Response.json({ error: "denied" }, { status }))
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: false })
    await replayOfflineReparent(scope)
    expect(post).toHaveBeenCalledTimes(1)
    expect(await journal.read(scope)).toEqual({ ...saved, state: "conflict" })
    expect((await replica().read(scope))?.snapshot).toEqual(board)
  })

  it.each(["viewer", "public", "revoked"])("never sends on verified %s access", async reason => {
    if (reason === "revoked") vi.mocked(loadJazzCanvas).mockRejectedValueOnce(new JazzCanvasApiError(403, "load"))
    else vi.mocked(loadJazzCanvas).mockResolvedValueOnce({ ...board, role: "viewer", public_read: reason === "public" })
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: false, synced: false })
    await replayOfflineReparent(scope)
    expect(post).not.toHaveBeenCalled()
    expect(await journal.read(scope)).toEqual({ ...saved, state: "conflict" })
    expect(!!await replica().read(scope)).toBe(reason === "viewer")
  })

  it("checks stored partition, live account, subject, board and identity again after dispatch", async () => {
    await replayOfflineReparent({ ...scope, subjectId: "other" })
    expect(currentJazzIdentity).not.toHaveBeenCalled()
    vi.mocked(currentJazzIdentity).mockResolvedValueOnce({ ...identity, accountId: "other" })
    await replayOfflineReparent(scope)
    vi.mocked(currentJazzIdentity).mockResolvedValueOnce(identity).mockResolvedValueOnce({ ...identity, id: "other" })
    await replayOfflineReparent(scope)
    vi.mocked(loadJazzCanvas).mockResolvedValueOnce({ ...board, board_id: "other" })
    await replayOfflineReparent(scope)
    expect(post).not.toHaveBeenCalled()
    expect(await journal.read(scope)).toEqual(saved)
    post.mockImplementationOnce(async () => {
      vi.mocked(currentJazzIdentity).mockResolvedValueOnce({ ...identity, id: "other" })
      return Response.json(receipt(saved))
    })
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: false })
    expect(await journal.read(scope)).toEqual({ ...saved, state: "attempted" })
    expect((await replica().read(scope))?.snapshot).toEqual(board)
  })

  it("preserves exact bytes across ambiguous transport failures and mismatched session", async () => {
    post.mockRejectedValueOnce(new TypeError("disconnected before dispatch"))
    for (const status of [401, 408, 425, 429]) post.mockResolvedValueOnce(new Response(null, { status }))
    post.mockResolvedValueOnce(Response.json({ error: "ACCOUNT_CHANGED" }, { status: 403 }))
    for (let i = 0; i < 6; i++) {
      expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: false })
      expect(await journal.read(scope)).toEqual({ ...saved, state: "attempted" })
    }
    post.mockResolvedValueOnce(Response.json(receipt(saved)))
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: true, replayed: false })
    expect(new Set(post.mock.calls.map(([, options]) => options?.body))).toEqual(new Set([saved.body]))
  })

  it("invalidates the replica when access is revoked between preflight and POST", async () => {
    post.mockImplementationOnce(async () => {
      vi.mocked(loadJazzCanvas).mockRejectedValueOnce(new JazzCanvasApiError(403, "load"))
      return Response.json({ error: "Canvas access denied" }, { status: 403 })
    })
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: false })
    expect(await journal.read(scope)).toEqual({ ...saved, state: "conflict" })
    expect(await replica().read(scope)).toBeNull()
    await replayOfflineReparent(scope)
    expect(post).toHaveBeenCalledTimes(1)
  })

  it("does not submit a cancelled or replaced pending move after a slow board check", async () => {
    vi.mocked(loadJazzCanvas).mockImplementationOnce(async () => {
      await journal.cancel(saved)
      await journal.enqueue((await replica().read(scope))!, note, target)
      return board
    })
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: false, synced: false })
    expect(post).not.toHaveBeenCalled()
    const replacement = await journal.read(scope)
    expect(replacement?.state).toBe("pending")
    expect(replacement?.requestId).not.toBe(saved.requestId)
  })

  it("never overwrites a newer downloaded board racing a valid old receipt", async () => {
    const newer = { ...board, entities: [...board.entities.slice(0, 2), node(note, 9, source)] }
    post.mockImplementationOnce(async () => {
      await replica().save(scope, "Changed", newer)
      return Response.json(receipt(saved, true))
    })
    expect(await replayOfflineReparent(scope)).toEqual({ attempted: true, synced: false, replayed: true })
    expect(await journal.read(scope)).toEqual({ ...saved, state: "attempted" })
    expect((await replica().read(scope))?.snapshot).toEqual(newer)
    await replayOfflineReparent(scope)
    expect(post).toHaveBeenCalledTimes(1)
  })
})
