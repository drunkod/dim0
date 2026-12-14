import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { addNode, freshStore, resetIdb } from "@/test/canvas"
import { engineCases } from "@/test/engines"
import type { StorageEngine } from "./engine"
import { BoardPersistence } from "./board-persistence"
import { BoardRegistry, newLocalBoard } from "./board-registry"
import { IndexedDbEngine } from "./indexeddb-engine"


// Engine-agnostic behaviour — run against every StorageEngine.
for (const { label, make } of engineCases) describe(`BoardRegistry (${label})`, () => {
  let engine: StorageEngine


  beforeEach(async () => {
    engine = await make()
  })


  afterEach(() => {
    engine.close()
  })


  it("creates, gets, and lists local-only boards (no account)", async () => {
    const reg = new BoardRegistry({ engine })
    const a = newLocalBoard("Ideas", 1000)
    const b = newLocalBoard("Tasks", 2000)
    await reg.createBoard(a)
    await reg.createBoard(b)

    expect((await reg.getBoard(a.id))?.title).toBe("Ideas")
    expect((await reg.listBoards()).map((m) => m.title).sort()).toEqual(["Ideas", "Tasks"])
    expect((await reg.getBoard(a.id))?.kind).toBe("local-only")
  })


  it("pins board metadata and content while an adoption journal is pending", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Pending", 1000)
    await reg.createBoard(board)
    await engine.put("sync_meta", { boardId: board.id, syncedSeq: 0, jazzAdoption: { state: "pending" } })

    await expect(reg.renameBoard(board.id, "Changed")).rejects.toThrow(/Resume sync/)
    await expect(reg.deleteBoard(board.id)).rejects.toThrow(/Resume sync/)
    expect((await reg.getBoard(board.id))?.title).toBe("Pending")
    expect(await engine.get("sync_meta", board.id)).toMatchObject({ jazzAdoption: { state: "pending" } })
  })


  it("setBoardContext stores the purpose + drift baseline, leaving title/kind intact", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Ideas", 1000)
    await reg.createBoard(board)
    await reg.setBoardContext(board.id, "A board about trip planning.", { derivedAt: 5000, deriveSeq: 42 })
    const meta = await reg.getBoard(board.id)
    expect(meta?.context).toBe("A board about trip planning.")
    expect(meta?.contextDerivedAt).toBe(5000)
    expect(meta?.contextDeriveSeq).toBe(42)
    expect(meta?.title).toBe("Ideas") // untouched
    expect(meta?.kind).toBe("local-only")
  })


  it("setBoardContext no-ops for a board that doesn't exist", async () => {
    const reg = new BoardRegistry({ engine })
    await reg.setBoardContext("ghost", "x", { derivedAt: 1, deriveSeq: 1 })
    expect(await reg.getBoard("ghost")).toBeUndefined()
  })


  it("deleteBoard cascades: meta + view + content all removed, no orphans", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Doomed", 1000)
    await reg.createBoard(board)
    await reg.saveView(board.id, { camera: { x: 1, y: 2, z: 1 }, selection: [] })

    // write some content
    const p = new BoardPersistence(board.id, { engine })
    const store = freshStore("c")
    p.attach(store)
    addNode(store, "n1")
    await p.flush()

    await reg.deleteBoard(board.id)

    expect(await reg.getBoard(board.id)).toBeUndefined()
    expect(await reg.loadView(board.id)).toBeUndefined()
    // content gone: a fresh persistence on the same engine loads empty
    const p2 = new BoardPersistence(board.id, { engine })
    expect((await p2.load()).nodes).toHaveLength(0)
  })


  it("deleteBoard cascades to the board's chats and messages, sparing other boards", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Doomed", 1000)
    await reg.createBoard(board)

    await engine.put("chats", { id: "chat-1", boardId: board.id, updatedAt: 1 })
    await engine.put("chats", { id: "chat-2", boardId: board.id, updatedAt: 2 })
    await engine.put("chats", { id: "chat-x", boardId: "other-board", updatedAt: 3 })
    await engine.put("chat_messages", { chatUid: "chat-1", id: "m1", role: "user", content: { markdown: "hi" }, order: 0 })
    await engine.put("chat_messages", { chatUid: "chat-2", id: "m2", role: "user", content: { markdown: "yo" }, order: 0 })
    await engine.put("chat_messages", { chatUid: "chat-x", id: "mx", role: "user", content: { markdown: "keep" }, order: 0 })

    await reg.deleteBoard(board.id)

    expect(await engine.list("chats", { index: "by-board", range: { lower: board.id, upper: board.id } })).toHaveLength(0)
    expect(await engine.get("chat_messages", ["chat-1", "m1"])).toBeUndefined()
    expect(await engine.get("chat_messages", ["chat-2", "m2"])).toBeUndefined()
    expect(await engine.get("chats", "chat-x")).toBeDefined()
    expect(await engine.get("chat_messages", ["chat-x", "mx"])).toBeDefined()
  })


  it("deleteBoard cascades the sync cursor (sync_meta), sparing other boards", async () => {
    // A stale sync_meta left behind is a silent data-loss trap: re-hydrating the
    // same board id later would treat fresh edits as already-acked.
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Doomed", 1000)
    await reg.createBoard(board)
    await engine.put("sync_meta", { boardId: board.id, syncedSeq: 42 })
    await engine.put("sync_meta", { boardId: "other-board", syncedSeq: 7 })
    // Same trap for the agent snapshot cursor.
    await engine.put("snapshot_meta", { boardId: board.id, seenSeq: 42 })
    await engine.put("snapshot_meta", { boardId: "other-board", seenSeq: 7 })

    await reg.deleteBoard(board.id)

    expect(await engine.get("sync_meta", board.id)).toBeUndefined()
    expect(await engine.get("sync_meta", "other-board")).toBeDefined() // spared
    expect(await engine.get("snapshot_meta", board.id)).toBeUndefined()
    expect(await engine.get("snapshot_meta", "other-board")).toBeDefined() // spared
  })


  it("setSyncEngine flips the stored engine and bumps updatedAt; no-op if absent", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Promotable", 1000)
    await reg.createBoard(board)
    expect((await reg.getBoard(board.id))?.syncEngine).toBeUndefined()

    await reg.setSyncEngine(board.id, "v2", 5000)
    const promoted = await reg.getBoard(board.id)
    expect(promoted?.syncEngine).toBe("v2")
    expect(promoted?.updatedAt).toBe(5000)
    // other fields preserved
    expect(promoted?.title).toBe("Promotable")
    expect(promoted?.kind).toBe("local-only")

    // no-op on a missing board (no throw, nothing created)
    await reg.setSyncEngine("ghost", "v2")
    expect(await reg.getBoard("ghost")).toBeUndefined()
  })


  it("markSynced promotes local → synced: sets kind, engine, owner; no-op if absent", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Promote me", 1000)
    await reg.createBoard(board)
    expect((await reg.getBoard(board.id))?.kind).toBe("local-only")

    await reg.markSynced(board.id, { syncEngine: "v2", ownerId: "owner-1" }, 6000)
    const synced = await reg.getBoard(board.id)
    expect(synced?.kind).toBe("synced")
    expect(synced?.syncEngine).toBe("v2")
    expect(synced?.ownerId).toBe("owner-1")
    expect(synced?.updatedAt).toBe(6000)
    expect(synced?.title).toBe("Promote me") // content/title preserved

    await reg.markSynced("ghost", { syncEngine: "v2", ownerId: "x" })
    expect(await reg.getBoard("ghost")).toBeUndefined()
  })


  it("markJazzAdopted checks title and exact content seq, and cannot be overwritten by local metadata", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Frozen", 1000)
    await reg.createBoard(board)
    const persistence = new BoardPersistence(board.id, { engine })
    const store = freshStore("c")
    persistence.attach(store)
    addNode(store, "n1")
    await persistence.flush()
    const captured = await persistence.capture()
    addNode(store, "late-edit")

    await expect(reg.markJazzAdopted(board.id, { actorId: "acct", title: "stale", expectedSeq: captured.seq })).rejects.toThrow(/title changed/)
    await expect(reg.markJazzAdopted(board.id, { actorId: "acct", title: board.title, expectedSeq: captured.seq - 1 })).rejects.toThrow(/changed during promotion/)
    const adopted = await reg.markJazzAdopted(board.id, { actorId: "acct", title: board.title, expectedSeq: captured.seq, expectedContent: captured.content }, 2000)
    expect(adopted).toMatchObject({ kind: "synced", ownerId: "acct", jazzAdoptedAccountId: "acct", title: "Frozen" })
    expect(adopted.syncEngine).toBeUndefined()

    await reg.renameBoard(board.id, "stale rename")
    await reg.setThumbnail(board.id, "stale thumbnail")
    await reg.deleteBoard(board.id)
    expect((await reg.getBoard(board.id))?.title).toBe("Frozen")
    await expect(persistence.foldBase(captured.content, captured.seq)).rejects.toThrow(/adopted/)
    await expect(persistence.flush()).rejects.toThrow(/adopted/)
    await expect(persistence.flush()).rejects.toThrow(/adopted/)
    persistence.close()
  })


  it("keeps local authority when a snapshot is replaced at the same sequence before cutover", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Same-sequence fold", 1000)
    await reg.createBoard(board)
    const persistence = new BoardPersistence(board.id, { engine })
    const store = freshStore("c")
    const detach = persistence.attach(store)
    try {
      addNode(store, "captured")
      await persistence.flush()
      const captured = await persistence.captureForAdoption()
      const opts = { actorId: "acct", title: board.title, expectedSeq: captured.seq, expectedContent: captured.content }
      const journal = { boardId: board.id, syncedSeq: 0, jazzAdoption: { acknowledgedSeq: captured.seq } }
      await engine.put("sync_meta", journal)

      // An equal seq does not identify the content that was verified remotely.
      const replacement = structuredClone(captured.content)
      replacement.nodes[0] = { ...replacement.nodes[0], content: "Saved after the final capture" }
      await persistence.foldBase(replacement, captured.seq)
      await expect(reg.markJazzAdopted(board.id, opts)).rejects.toThrow(/changed during promotion/)
      expect(await reg.getBoard(board.id)).toEqual(board)
      expect(await engine.get("sync_meta", board.id)).toEqual(journal)
      expect((await persistence.capture()).content).toEqual(replacement)

      const current = await persistence.captureForAdoption()
      // A structurally identical fold need not preserve object-key insertion order.
      const { groups, ...rest } = current.content
      await persistence.foldBase({ groups, ...rest }, current.seq)
      await expect(reg.markJazzAdopted(board.id, { ...opts, expectedContent: current.content }))
        .resolves.toMatchObject({ kind: "synced", jazzAdoptedAccountId: "acct" })
    } finally {
      detach()
      persistence.close()
    }
  })


  it("markJazzAdopted rejects nonempty transcripts and documents but allows empty chats", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Chatty", 1000)
    await reg.createBoard(board)
    await engine.put("chats", { id: "empty-chat", boardId: board.id, updatedAt: 1 })
    await engine.put("chats", { id: "used-chat", boardId: board.id, updatedAt: 2 })
    await engine.put("chat_messages", { chatUid: "used-chat", id: "m1", role: "user", content: { markdown: "hello" }, order: 0 })
    await expect(reg.markJazzAdopted(board.id, { actorId: "acct", title: board.title, expectedSeq: 0 })).rejects.toThrow(/transcripts/)
    await engine.delete("chat_messages", ["used-chat", "m1"])
    await engine.put("documents", { id: "doc", boardId: board.id, title: "doc", pages: 1, createdAt: 1 })
    await expect(reg.markJazzAdopted(board.id, { actorId: "acct", title: board.title, expectedSeq: 0 })).rejects.toThrow(/documents/)
    await engine.delete("documents", "doc")
    expect((await reg.markJazzAdopted(board.id, { actorId: "acct", title: board.title, expectedSeq: 0 })).kind).toBe("synced")
  })


  it("compares captured document chunks again in the final adoption transaction",async()=>{
    const reg=new BoardRegistry({engine})
    const board=newLocalBoard("Document",1000)
    await reg.createBoard(board)
    const doc={id:"doc",boardId:board.id,title:"fixture.md",pages:1,createdAt:1}
    const chunk={chunkId:"doc#0",docId:"doc",boardId:board.id,index:0,text:"old text"}
    await engine.put("documents",doc)
    await engine.put("chunks",chunk)
    const expectedDocuments=[{id:doc.id,title:doc.title,pages:1 as const,chunks:[{index:0,text:chunk.text}]}]
    const opts={actorId:"acct",title:board.title,expectedSeq:0,expectedDocuments}
    await engine.put("chunks",{...chunk,text:"new text"})
    await expect(reg.markJazzAdopted(board.id,opts)).rejects.toThrow(/documents changed/)
    expect((await reg.getBoard(board.id))?.kind).toBe("local-only")
    await engine.put("chunks",chunk)
    expect((await reg.markJazzAdopted(board.id,opts)).kind).toBe("synced")
  })


  it("Wave117 captures exact PDF pages and rejects a changed page at registry cutover", async () => {
    const reg=new BoardRegistry({engine}),board=newLocalBoard("Paged document",1000)
    await reg.createBoard(board)
    const doc={id:"doc",boardId:board.id,title:"fixture.pdf",pages:3,createdAt:1}
    const first={chunkId:"doc#0",docId:"doc",boardId:board.id,index:0,text:"Page two",page:2}
    const second={...first,chunkId:"doc#1",index:1,text:"Page three",page:3}
    await engine.put("documents",doc)
    await engine.put("chunks",second);await engine.put("chunks",first)
    const persistence=new BoardPersistence(board.id,{engine})
    try{
      const capture=await persistence.captureWithDocuments()
      expect(capture.documents).toEqual([{id:"doc",title:"fixture.pdf",pages:3,chunks:[{index:0,text:"Page two",page:2},{index:1,text:"Page three",page:3}]}])
      const opts={actorId:"acct",title:board.title,expectedSeq:0,expectedDocuments:capture.documents}
      await engine.put("chunks",{...first,page:1})
      await expect(reg.markJazzAdopted(board.id,opts)).rejects.toThrow(/documents changed/)
      expect((await reg.getBoard(board.id))?.kind).toBe("local-only")
      for(const page of [0,4,1.5,NaN]){
        await engine.put("chunks",{...first,page})
        await expect(persistence.captureWithDocuments()).rejects.toThrow(/chunk page/)
      }
      await engine.put("chunks",first);await engine.put("chunks",{...second,page:1})
      await expect(persistence.captureWithDocuments()).rejects.toThrow(/chunk page/)
      await engine.put("chunks",second)
      await engine.put("documents",{...doc,pages:31})
      await expect(persistence.captureWithDocuments()).rejects.toThrow(/bounded PDF/)
      await engine.put("documents",doc)
      await expect(reg.markJazzAdopted(board.id,opts)).resolves.toMatchObject({kind:"synced"})
    }finally{persistence.close()}
  })

  it("view state round-trips and is separate from content", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Viewed", 1000)
    await reg.createBoard(board)

    const view = { camera: { x: 10, y: 20, z: 1.5 }, selection: [] }
    await reg.saveView(board.id, view)
    expect(await reg.loadView(board.id)).toEqual(view)

    // content carries no camera/selection (separation by construction)
    const p = new BoardPersistence(board.id, { engine })
    const content = await p.load()
    expect("camera" in content).toBe(false)
    expect("selection" in content).toBe(false)
  })


  it("setThumbnail stores a data URL on the board", async () => {
    const reg = new BoardRegistry({ engine })
    const board = newLocalBoard("Pic", 1000)
    await reg.createBoard(board)
    await reg.setThumbnail(board.id, "data:image/png;base64,AAAA")
    expect((await reg.getBoard(board.id))?.thumbnail).toBe("data:image/png;base64,AAAA")
  })


  it("setThumbnail is a no-op for a missing board", async () => {
    const reg = new BoardRegistry({ engine })
    await reg.setThumbnail("ghost", "data:image/png;base64,AAAA")
    expect(await reg.getBoard("ghost")).toBeUndefined()
  })
})


// Durability across connections is an IndexedDB property, not a port contract
// (InMemoryEngine deliberately doesn't persist), so these stay IndexedDB-specific.
describe("BoardRegistry (IndexedDB durability + lifecycle)", () => {
  beforeEach(() => {
    resetIdb()
  })


  it("survives a reload (a new connection sees prior boards)", async () => {
    const reg = new BoardRegistry()
    await reg.init()
    const board = newLocalBoard("Persisted", 1000)
    await reg.createBoard(board)
    reg.close()

    const reg2 = new BoardRegistry()
    await reg2.init()
    expect((await reg2.getBoard(board.id))?.title).toBe("Persisted")
    reg2.close()
  })


  it("close() leaves an injected engine open for its owner", async () => {
    const engine = await IndexedDbEngine.open()
    const reg = new BoardRegistry({ engine })
    reg.close()
    // The shared engine is still usable after the repo closes.
    await engine.put("boards", newLocalBoard("Still here", 1000))
    expect(await engine.list("boards")).toHaveLength(1)
    engine.close()
  })
})
