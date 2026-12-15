import { asNodeId } from "@canvas-harness/core"
import { afterEach, expect, it, vi } from "vitest"
import { createLocalStores, getLocalStores } from "@/features/local-stores"
import type { BoardContent, DimNode } from "../model"
import { BoardRegistry, newLocalBoard } from "../persist/local/board-registry"
import { IndexedDbEngine } from "../persist/local/indexeddb-engine"
import { currentJazzIdentity } from "./jazz-auth-client"
import { serializeCapturedImages, validateProtectedAdoptionTail, type JazzAdoptionCommand } from "./jazz-board-adoption"
import { adoptionSnapshotHash, captureEntities, promoteLocalJazzBoard } from "./promote-local-jazz-board"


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
function fixture(url = png, secondUrl?: string, withText = false) {
  const meta = newLocalBoard("One ordinary folder", 1000)
  const boardId = meta.id
  const folderId = nodeId()
  const imageId = asNodeId("1".repeat(32))
  const node = (id: DimNode["id"], type: "folder" | "image" | "text", parentId?: string, source = url): DimNode => {
    const data = {
      meta: { v: 1, createdAt: 1, updatedAt: 1 },
      noteType: "note", styleType: type, version: 1, graphUid: boardId, parentId,
      properties: type === "image" ? { imageUrl: { type: "image", image: { url: source } } } : {},
    }
    return { id, type, x: 5, y: 7, w: 100, h: 80, z: 0, angle: 0, content: "", style: {}, groups: [], data }
  }
  const folder = node(folderId, "folder")
  const image = node(imageId, "image", folderId)
  const content: BoardContent = {
    schemaVersion: 1 as BoardContent["schemaVersion"], nodes: [folder, image], edges: [], groups: [],
  }
  if (secondUrl) content.nodes.push(node(asNodeId("2".repeat(32)), "image", folderId, secondUrl))
  if (withText) content.nodes.push({ ...node(nodeId(), "text", folderId), content: "До и после **обновления**" })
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


it("binds two distinct sibling images by ID, independent of canvas ordering", async () => {
  const { boardId, content, folderId, node } = fixture(png, jpeg)
  content.nodes.reverse()
  const images = await serializeCapturedImages(content, boardId)
  const entities = captureEntities(content, boardId, [], images)
  expect(images).toMatchObject([
    { entityId: content.nodes[1]!.id, mime: "image/png", base64: png.split(",")[1] },
    { entityId: content.nodes[0]!.id, mime: "image/jpeg", base64: jpeg.split(",")[1] },
  ])
  expect(images[0]!.assetId).not.toBe(images[1]!.assetId)
  for (const { entityId, assetId } of images) {
    const row = entities.find(entry => entry.payload.id === entityId)
    expect(row?.payload).toMatchObject({
      parentId: folderId, graphUid: boardId, properties: {
        imageUrl: { image: { url: `/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}` } },
      },
    })
  }
  expect(() => captureEntities(content, boardId, [], [...images].reverse())).toThrow()
  expect(() => captureEntities(content, boardId, [], images, true)).toThrow()
  const extra = node(nodeId(), "image", folderId, "data:image/png;base64,iVBORw0KGgo=")
  const three = { ...content, nodes: [...content.nodes, extra] }
  const sidecars = await serializeCapturedImages(three, boardId)
  expect(() => captureEntities(three, boardId, [], sidecars)).toThrow()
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
  // Two nodes with identical bytes still alias the same asset.
  const two = { ...content, nodes: [folder, image, node(nodeId(), "image", folder.id)] }
  const both = await serializeCapturedImages(two, boardId)
  expect(() => captureEntities(two, boardId, [], both)).toThrow()
})


it.each([1, 2])("preserves one direct Text sibling alongside %i image(s), regardless of canvas order", async count => {
  const { boardId, content, folderId } = fixture(png, count === 2 ? jpeg : undefined, true)
  content.nodes.reverse()
  const text = content.nodes[0]!
  const images = await serializeCapturedImages(content, boardId)
  const entities = captureEntities(content, boardId, [], images)
  expect(images).toHaveLength(count)
  expect(entities).toHaveLength(count + 2)
  expect(entities[0]).toMatchObject({ kind: "node", payload: {
    id: text.id, type: "note", style: { type: "text" }, parentId: folderId, graphUid: boardId,
    content: { markdown: text.content },
  } })
  expect(() => captureEntities(content, boardId, [], images, true)).toThrow()
})


it("rejects foreign or disguised Text before normalization, and rejects unsupported siblings", async () => {
  const { boardId, content, folderId, imageId, node } = fixture()
  const images = await serializeCapturedImages(content, boardId)
  const text = { ...node(nodeId(), "text", folderId), content: "Ordinary note" }
  const capture = (...extra: DimNode[]) => captureEntities({ ...content, nodes: [...extra, ...content.nodes] }, boardId, [], images)
  const withData = (fields: Record<string, unknown>) => ({ ...text, data: { ...text.data!, ...fields } })
  expect(() => capture(withData({ graphUid: crypto.randomUUID() }))).toThrow(/this board/)
  expect(() => capture(withData({ sheetParentId: folderId }))).toThrow(/Sheet/)
  expect(() => capture({ ...text, type: "sheet" })).toThrow(/Text/)
  for (const invalid of [
    withData({ parentId: null }),
    withData({ parentId: imageId }),
    withData({ src: png }),
    withData({ url: "https://example.test/" }),
    withData({ properties: { imageUrl: { type: "image", image: { url: "https://example.test/a.jpg" } } } }),
    { ...text, content: "data:image/png;base64,abc" },
    { ...text, content: "x".repeat(16001) },
    { ...text, groups: ["group"] as DimNode["groups"] },
  ]) expect(() => capture(invalid)).toThrow(/Text/)
  expect(() => capture(text, { ...text, id: nodeId() })).toThrow(/Text/)
})


const changes = [[1, "parent"], [1, "bytes"], [2, "parent"], [2, "bytes"], [3, "body"], [3, "parent"]] as const


it.each(changes)("keeps local authority after child %i changes its %s at the same sequence", async (index, change) => {
  const { meta, boardId, content, node, folder } = fixture(png, index >= 2 ? jpeg : undefined, index === 3)
  const changed = structuredClone(content)
  if (change === "parent") changed.nodes[index]!.data!.parentId = nodeId()
  else if (change === "body") changed.nodes[index]!.content = "Local edit"
  else changed.nodes[index] = node(changed.nodes[index]!.id, "image", folder.id, "data:image/jpeg;base64,/9j/AQID")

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
    if (path === adopt) return Response.json({ boardId, adopted: true, replayed: true, capturedSeq: seq, entityCount: content.nodes.length })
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
    expect(pending?.jazzAdoption.initial.entities[index]!.payload.parentId).toBe(folder.id)
    expect(pending?.jazzAdoption.initial.images).toEqual(await serializeCapturedImages(content, boardId))
    // Same sequence, different local bytes, text or parent: no retry POST, even after reopening.
    await engine.put("snapshots", { seq, content: changed }, boardId)
    await expect(promote()).rejects.toThrow()
    expect(calls).toEqual([adopt])
    expect(await engine.get("sync_meta", boardId)).toEqual(pending)
    await engine.put("snapshots", { seq, content }, boardId)
    if (change === "body") {
      // The final identity check can yield to another tab before the retry.
      vi.mocked(currentJazzIdentity).mockResolvedValueOnce(owner).mockImplementationOnce(async () => {
        await engine.put("snapshots", { seq, content: changed }, boardId)
        return owner
      })
      await expect(promote()).rejects.toThrow()
      expect(calls).toEqual([adopt])
      expect(await engine.get("sync_meta", boardId)).toEqual(pending)
      await engine.put("snapshots", { seq, content }, boardId)
    }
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


it.each([false, true])("replays a two-image sequence-only tail and verifies the exact receipt (Text: %s)", async withText => {
  const { boardId, content, meta } = fixture(png, jpeg, withText)
  const engine = await IndexedDbEngine.open("sibling-images-" + crypto.randomUUID())
  const registry = new BoardRegistry({ engine })
  const promote = () => promoteLocalJazzBoard(boardId, owner)
  const adopt = "/patchboard-private/api/boards/adopt"
  const calls: string[] = []
  let frozen = ""
  let tail = ""
  let verified = false
  vi.mocked(currentJazzIdentity).mockResolvedValue(owner)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.stubGlobal("navigator", { locks: { request: async (_: string, _options: unknown, run: (lock: object) => Promise<unknown>) => run({}) } })
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    calls.push(path)
    if (!frozen) {
      frozen = String(init?.body)
      await engine.put("snapshots", { seq: 5, content }, boardId)
    }
    const initial = JSON.parse(frozen) as JazzAdoptionCommand
    const rows = baseline(initial.entities)
    const snapshotHash = await adoptionSnapshotHash(rows)
    if (path === adopt) {
      expect(init?.body).toBe(frozen)
      return Response.json({ boardId, adopted: true, capturedSeq: 4, entityCount: content.nodes.length })
    }
    if (path === adopt + "/reconcile") {
      if (!tail) {
        tail = String(init?.body)
        expect(JSON.parse(tail)).toMatchObject({ initial, previous: rows, capturedSeq: 5, entities: initial.entities })
        throw new Error("Lost tail response")
      }
      expect(init?.body).toBe(tail)
      return Response.json({ receiptId: "tail", capturedSeq: 5, replayed: true, snapshotHash })
    }
    if (path === adopt + "/verify-capture") {
      expect(init?.body).toBe(frozen)
      const headers = new Headers(init?.headers)
      expect(headers.get("x-adoption-captured-seq")).toBe("5")
      expect(headers.get("x-adoption-snapshot-hash")).toBe(snapshotHash)
      return Response.json({ boardId, verified, documentCount: 0 })
    }
    expect(path).toBe("/patchboard-private/api/canvas?board_id=" + boardId)
    return Response.json({ board_id: boardId, role: "owner", entities: rows })
  })
  try {
    await registry.createBoard(meta)
    await engine.put("snapshots", { seq: 4, content }, boardId)
    await expect(promote()).rejects.toThrow("Lost tail response")
    const pending = await engine.get<{ jazzAdoption: { initial: JazzAdoptionCommand } }>("sync_meta", boardId)
    if (withText) {
      const changed = structuredClone(content)
      changed.nodes[3]!.content = "Edited while waiting for the tail receipt"
      await engine.put("snapshots", { seq: 5, content: changed }, boardId)
      await expect(promote()).rejects.toThrow()
      expect(calls).toEqual([adopt, adopt + "/reconcile"])
      expect(await engine.get("sync_meta", boardId)).toEqual(pending)
      expect((await registry.getBoard(boardId))?.kind).toBe("local-only")
      await engine.put("snapshots", { seq: 5, content }, boardId)
    }
    const broken = structuredClone(pending!)
    broken.jazzAdoption.initial.images!.reverse()
    await engine.put("sync_meta", broken)
    await expect(promote()).rejects.toThrow()
    expect(calls).toEqual([adopt, adopt + "/reconcile"])
    await engine.put("sync_meta", pending)
    await expect(promote()).rejects.toThrow("changed independently")
    expect((await registry.getBoard(boardId))?.kind).toBe("local-only")
    verified = true
    await expect(promote()).resolves.toEqual({ boardId, capturedSeq: 5 })
    expect(calls.filter(path => path.endsWith("/reconcile"))).toHaveLength(2)
    expect((await registry.getBoard(boardId))?.kind).toBe("synced")
  } finally {
    engine.close()
  }
})
