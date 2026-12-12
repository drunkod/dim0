import { beforeEach, describe, expect, it, vi } from "vitest"
import { resetIdb } from "@/test/canvas"
import { getLocalStores } from "@/features/local-stores"
import { DocChunkIndex } from "./doc-index"
import { setDocIndexRef } from "./doc-index-ref"
import { rebuildDocIndex, refreshDocIndex } from "./use-doc-index"


beforeEach(() => resetIdb())


const seed = async (): Promise<void> => {
  const { docs } = await getLocalStores()
  await docs.addDocument({ id: "d1", boardId: "b1", title: "Report", pages: 1, createdAt: 0 })
  await docs.addChunks([
    { chunkId: "d1#0", docId: "d1", boardId: "b1", index: 0, text: "Q3 revenue grew 20%." },
    { chunkId: "d1#1", docId: "d1", boardId: "b1", index: 1, text: "Headcount stayed flat." },
  ])
  // A different board's doc must not leak into b1's index.
  await docs.addDocument({ id: "d2", boardId: "b2", title: "Other", pages: 1, createdAt: 0 })
  await docs.addChunks([{ chunkId: "d2#0", docId: "d2", boardId: "b2", index: 0, text: "revenue elsewhere" }])
}


describe("rebuildDocIndex", () => {
  it("indexes a board's chunks joined to their document title (for citations)", async () => {
    await seed()
    const index = new DocChunkIndex()
    await rebuildDocIndex(index, "b1")
    expect(index.count()).toBe(2) // only b1's chunks
    const hits = await index.query("revenue")
    expect(hits[0]).toMatchObject({ chunkId: "d1#0", docId: "d1", docTitle: "Report" })
  })

  it("does not restore a superseded PDF citation when the opening read finishes late", async () => {
    const { docs } = await getLocalStores()
    const index = new DocChunkIndex()
    const doc = { id: "d1", boardId: "b1", title: "Report.pdf", pages: 3, createdAt: 0 }
    const chunk = { chunkId: "d1#0", docId: doc.id, boardId: doc.boardId, index: 0 }
    await docs.replaceDocument(doc, [{ ...chunk, text: "lighthouse", page: 2 }])
    const read = docs.chunksForBoard.bind(docs)
    let held!: () => void, release!: () => void
    const captured = new Promise<void>((resolve) => { held = resolve })
    const resume = new Promise<void>((resolve) => { release = resolve })
    const spy = vi.spyOn(docs, "chunksForBoard").mockImplementationOnce(async (boardId) => {
      const rows = await read(boardId)
      held()
      await resume
      return rows
    })
    const opening = rebuildDocIndex(index, doc.boardId)
    try {
      await captured
      await docs.replaceDocument(doc, [{ ...chunk, text: "sequoia", page: 3 }])
      await rebuildDocIndex(index, doc.boardId)
    } finally {
      release()
      spy.mockRestore()
      await opening
    }
    expect(await index.query("lighthouse")).toEqual([])
    expect(await index.query("sequoia")).toEqual([
      { chunkId: chunk.chunkId, docId: doc.id, docTitle: doc.title, text: "sequoia", page: 3 },
    ])
  })

  it("allows a deletion refresh to recover after an earlier publication rejects", async () => {
    await seed()
    const { docs } = await getLocalStores()
    const index = new DocChunkIndex()
    let started!: () => void, release!: () => void
    const pending = new Promise<void>((resolve) => { started = resolve })
    const resume = new Promise<void>((resolve) => { release = resolve })
    const spy = vi.spyOn(index, "rebuild").mockImplementationOnce(async () => {
      started()
      await resume
      throw new Error("index failed")
    })
    const opening = rebuildDocIndex(index, "b1")
    await pending
    await docs.deleteDocument("d1")
    const deletion = rebuildDocIndex(index, "b1")
    release()
    await expect(opening).rejects.toThrow("index failed")
    await deletion
    expect(spy).toHaveBeenCalledTimes(2)
    expect(spy).toHaveBeenLastCalledWith([])
    spy.mockRestore()
    expect(index.count()).toBe(0)
  })

  it("scopes strictly to the board (no cross-board leakage)", async () => {
    await seed()
    const index = new DocChunkIndex()
    await rebuildDocIndex(index, "b1")
    // "revenue elsewhere" (b2) must not be reachable through b1's index.
    expect((await index.query("elsewhere"))).toEqual([])
  })
})


describe("refreshDocIndex", () => {
  it("rebuilds the active (ref) index for the board, ignoring when no index is mounted", async () => {
    await refreshDocIndex("b1") // no ref set → no throw
    await seed()
    const index = new DocChunkIndex()
    setDocIndexRef(index)
    await refreshDocIndex("b1")
    expect(index.count()).toBe(2)
    setDocIndexRef(null)
  })
})
