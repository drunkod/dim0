import { asNodeId } from "@canvas-harness/core"
import { afterEach, expect, it, vi } from "vitest"
import { createLocalStores, getLocalStores } from "@/features/local-stores"
import type { BoardContent, DimNode } from "../model"
import { BoardRegistry, newLocalBoard } from "../persist/local/board-registry"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import { currentJazzIdentity } from "./jazz-auth-client"
import { serializeCapturedImages, validateProtectedAdoptionTail, type JazzAdoptionCommand } from "./jazz-board-adoption"
import { captureEntities, promoteLocalJazzBoard } from "./promote-local-jazz-board"


vi.mock("@/features/local-stores", async original => ({
  ...(await original<typeof import("@/features/local-stores")>()), getLocalStores: vi.fn(),
}))
vi.mock("./jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))


const owner = { id: crypto.randomUUID(), accountId: crypto.randomUUID(), name: "Fixture owner" }
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII="
const jpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCSAKwN/9k="
const nodeId = () => asNodeId(crypto.randomUUID().replaceAll("-", ""))
const baseline = (rows: JazzAdoptionCommand["entities"]) =>
  rows.map(row => ({ ...row, version: 1, payload: { ...row.payload, version: 1 } }))


/** Local image properties carry the data URL, not a reference to a Jazz asset. */
function fixture(url = png) {
  const meta = newLocalBoard("One ordinary folder", 1000)
  const boardId = meta.id
  const folderId = nodeId()
  const imageId = nodeId()
  const node = (id: DimNode["id"], type: "folder" | "image", parentId?: string): DimNode => {
    const data = {
      meta: { v: 1, createdAt: 1, updatedAt: 1 },
      noteType: "note", styleType: type, version: 1, graphUid: boardId, parentId,
      properties: type === "image" ? { imageUrl: { type: "image", image: { url } } } : {},
    }
    return { id, type, x: 5, y: 7, w: 100, h: 80, z: 0, angle: 0, content: "", style: {}, groups: [], data }
  }
  const folder = node(folderId, "folder")
  const image = node(imageId, "image", folderId)
  const content: BoardContent = {
    schemaVersion: 1 as BoardContent["schemaVersion"], nodes: [folder, image], edges: [], groups: [],
  }
  return { meta, boardId, content, folderId, imageId, folder, image, node }
}


afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})


it.each([["image/png", png], ["image/jpeg", jpeg]])("captures one direct %s and freezes both IDs and payloads", async (mime, url) => {
  const { boardId, content, folderId, imageId, image } = fixture(url)
  const images = await serializeCapturedImages(content, boardId)
  const entities = captureEntities(content, boardId, [], images)
  expect(images).toMatchObject([{ mime, entityId: imageId, base64: url.split(",")[1] }])
  expect(entities).toMatchObject([
    { kind: "node", payload: { id: folderId, graphUid: boardId, style: { type: "folder" } } },
    { kind: "node", payload: { id: imageId, parentId: folderId, graphUid: boardId, properties: {
      imageUrl: { image: { url: "/patchboard-private/api/assets?board_id=" + boardId + "&asset_id=" + images[0]!.assetId } },
    } } },
  ])
  expect(JSON.stringify(content)).toContain(url)
  expect(() => captureEntities(content, boardId, [], images, true)).toThrow()
  const initial = { boardId, entities, images, actorId: owner.accountId, capturedSeq: 4, title: "Test", requestId: "initial" }
  const previous = baseline(entities)
  expect(() => validateProtectedAdoptionTail(initial, previous, [...entities].reverse())).not.toThrow()
  for (const [index, edit] of [[0, { label: { markdown: "Changed" } }], [1, { parentId: null }]] as const) {
    const changed = structuredClone(entities)
    Object.assign(changed[index]!.payload, edit)
    expect(() => validateProtectedAdoptionTail(initial, previous, changed)).toThrow()
    expect(() => validateProtectedAdoptionTail(initial, baseline(changed), entities)).toThrow()
  }
  const root = { ...content, nodes: [{ ...image, data: { ...image.data!, parentId: null } }] }
  expect(captureEntities(root, boardId, [], images)[0]!.payload.parentId).toBeNull()
})


it("does not generalize to other unlinked images, subtrees, groups or boards", async () => {
  const { content, boardId, folder, image, node } = fixture()
  const images = await serializeCapturedImages(content, boardId)
  const outer = node(nodeId(), "folder")
  const nested = node(folder.id, "folder", outer.id)
  for (const nodes of [
    [image], [folder, node(image.id, "image", nodeId())],
    [outer, nested, image], [outer, folder, image],
    [folder, { ...image, data: { ...image.data!, graphUid: crypto.randomUUID() } }],
    [folder, { ...image, data: { ...image.data!, deletedAt: "2026-01-01T00:00:00Z" } }],
    [folder, { ...image, groups: ["group"] as DimNode["groups"] }],
  ]) expect(() => captureEntities({ ...content, nodes }, boardId, [], images)).toThrow()
  const two = { ...content, nodes: [folder, image, node(nodeId(), "image", folder.id)] }
  const both = await serializeCapturedImages(two, boardId)
  expect(() => captureEntities(two, boardId, [], both)).toThrow()
})


it.each(["parent", "bytes"])("retains the journal and local authority after a same-sequence %s change", async change => {
  const { meta, boardId, content, image, folder } = fixture()
  const changed = structuredClone(content)
  if (change === "parent") changed.nodes[1]!.data!.parentId = nodeId()
  else changed.nodes[1] = {
    ...image, data: { ...image.data!, properties: { imageUrl: { type: "image", image: { url: jpeg } } } },
  } as DimNode

  const name = "direct-folder-" + crypto.randomUUID()
  let engine = await IndexedDbEngine.open(name)
  const reopen = async () => {
    engine.close()
    engine = await IndexedDbEngine.open(name)
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  }
  const adopt = "/patchboard-private/api/boards/adopt"
  const verify = adopt + "/verify-capture"
  const read = "/patchboard-private/api/canvas?board_id=" + boardId
  const calls: string[] = []
  let frozen = ""
  let drift = true
  const seq = 4
  vi.mocked(currentJazzIdentity).mockResolvedValue(owner)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.stubGlobal("navigator", { locks: { request: async (_: string, _options: unknown, run: (lock: object) => Promise<unknown>) => run({}) } })
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    calls.push(path)
    if (!frozen) {
      frozen = String(init?.body)
      throw new Error("Lost adoption response")
    }
    if (path === adopt || path === verify) expect(init?.body).toBe(frozen)
    if (path === adopt) return Response.json({ boardId, adopted: true, replayed: true, capturedSeq: seq, entityCount: 2 })
    if (path === verify) return Response.json({ boardId, verified: true, documentCount: 0 })
    if (path !== read) throw new Error("Unexpected route: " + path)
    const { entities } = JSON.parse(frozen) as JazzAdoptionCommand
    // Simulate a competing local fold after verification but before the registry transaction.
    if (drift) await engine.put("snapshots", { seq, content: changed }, boardId)
    return Response.json({ board_id: boardId, role: "owner", entities: baseline(entities) })
  })
  const promote = () => promoteLocalJazzBoard(boardId, owner)
  try {
    await new BoardRegistry({ engine }).createBoard(meta)
    await engine.put("snapshots", { seq, content }, boardId)
    await expect(promote()).rejects.toThrow("Lost adoption response")
    await reopen()
    const pending = await engine.get<{ jazzAdoption: { initial: JazzAdoptionCommand } }>("sync_meta", boardId)
    expect(JSON.stringify(pending?.jazzAdoption.initial)).toBe(frozen)
    expect(pending?.jazzAdoption.initial.entities[1]!.payload.parentId).toBe(folder.id)
    await expect(promote()).rejects.toThrow("Board content changed during promotion")
    await reopen()
    await expect(promote()).rejects.toThrow()
    expect(calls).toEqual([adopt, adopt, verify, read])
    expect(await engine.get("sync_meta", boardId)).toEqual(pending)
    expect(await engine.get("snapshots", boardId)).toEqual({ seq, content: changed })
    expect((await new BoardRegistry({ engine }).getBoard(boardId))?.kind).toBe("local-only")

    drift = false
    await engine.put("snapshots", { seq, content }, boardId)
    await expect(promote()).resolves.toEqual({ boardId, capturedSeq: seq })
    await reopen()
    expect(calls.slice(4)).toEqual([adopt, verify, read])
    expect(await new BoardRegistry({ engine }).listBoards()).toMatchObject([
      { id: boardId, kind: "synced", jazzAdoptedAccountId: owner.accountId },
    ])
  } finally {
    engine.close()
  }
})
