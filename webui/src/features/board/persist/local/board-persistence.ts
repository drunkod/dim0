/**
 * Local board persistence (A1) — snapshot + op-log via the `StorageEngine` port.
 *
 * Write path: each committed (non-remote) `change` batch is buffered and flushed
 * (debounced) to the oplog. Periodically `compact()` folds the tail into a fresh
 * snapshot. Read path: `load()` = snapshot + replay(oplog tail) → BoardContent.
 *
 * Replay reuses a throwaway canvas-harness store to apply ops, so op semantics
 * are never reimplemented. Appends are serialized through an internal queue so
 * seq assignment is monotonic; batches are de-duplicated by id (idempotency).
 *
 * Crash-safety: correctness never depends on the oplog being truncated. `load()`
 * only replays entries with `seq > snapshot.seq`, so a compaction that wrote the
 * snapshot but didn't delete the tail still loads correctly. The dangerous
 * inverse (oplog deleted without a snapshot) is prevented by doing both writes
 * in a single engine transaction (`writeSnapshot`).
 */
import { createCanvasStore } from "@canvas-harness/core"
import type { CanvasStore, OpBatch } from "@canvas-harness/core"
import type { BoardContent } from "@/features/board/model"
import { contentToScene, emptyContent, readContent } from "./codec"
import { pruneDanglingEdges } from "./integrity"
import { IndexedDbEngine } from "./indexeddb-engine"
import type { StorageEngine, Collection, Txn } from "./engine"
import { readAdoptionDocuments, type AdoptionDocument } from "./adoption-documents"
import {readAdoptionTranscript,type AdoptionTranscriptCapture} from "./adoption-transcript"
import type { SnapshotRecord, OplogRecord } from "./idb"
import type { ChunkRecord, DocumentRecord } from "./idb"
import { asNodeId, asBatchId } from "@canvas-harness/core"
import { planLocalNoteMove,planLocalNoteMoves, type LocalNoteMovePlan, type LocalMoveJournal } from "./local-note-move-plan"


export type BoardPersistenceOptions = { engine?: StorageEngine; dbName?: string; debounceMs?: number }


export class BoardPersistence {
  private engine: StorageEngine | null
  private readonly ownsEngine: boolean
  private seq = 0
  private queue: Promise<void> = Promise.resolve()
  private pending: { batch: OpBatch; serverSeq?: number }[] = []
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly seen = new Set<string>()
  private readonly boardId: string
  private readonly dbName?: string
  private readonly debounceMs: number

  /** Report whether this persistence instance owns the requested board. */
  belongsToBoard(boardId: string): boolean { return this.boardId === boardId }

  /** Materialize the exact writable local snapshot inside the caller's
   * transaction. Never accept relay ops or adopted/tombstoned metadata. */
  private async localMoveSnapshot(tx:Txn){
    const meta=await tx.get<{kind?:string;jazzAdoptedAccountId?:string;deletedAt?:number}>("boards",this.boardId)
    if(!meta||meta.kind!=="local-only"||meta.deletedAt!==undefined||meta.jazzAdoptedAccountId)throw new Error("Local board is no longer writable")
    const snap=await tx.get<SnapshotRecord>("snapshots",this.boardId)
    const baseSeq=snap?.seq??0
    const tail=await tx.list<OplogRecord>("oplog",{range:{lower:[this.boardId,baseSeq],upper:[this.boardId,Number.MAX_SAFE_INTEGER],lowerOpen:true}})
    const ordered=tail.slice().sort((a,b)=>a.seq-b.seq)
    if(ordered.some(row=>row.serverSeq!==undefined||row.boardId!==this.boardId))throw new Error("Local board has relay operations")
    const scene=createCanvasStore({initial:contentToScene(snap?.content??emptyContent())})
    for(const row of ordered)scene.applyBatch({...row.batch,origin:"remote"})
    const content=ordered.length?readContent(scene):snap?.content??emptyContent()
    const seq=ordered.at(-1)?.seq??baseSeq
    const metaSync=await tx.get<{jazzAdoption?:LocalMoveJournal}>("sync_meta",this.boardId)
    return {content,seq,journal:metaSync?.jazzAdoption}
  }

  async previewLocalNoteMove(sourceId:string,noteId:string,destinationId?:string):Promise<LocalNoteMovePlan>{
    await this.flush()
    return this.requireEngine().tx(["boards","snapshots","oplog","sync_meta"],async tx=>{
      const {content,seq,journal}=await this.localMoveSnapshot(tx)
      return planLocalNoteMove(content,this.boardId,sourceId,noteId,seq,journal,destinationId)
    })
  }

  async previewLocalNoteMoves(sourceId:string,noteId:string):Promise<LocalNoteMovePlan[]>{
    await this.flush()
    return this.requireEngine().tx(["boards","snapshots","oplog","sync_meta"],async tx=>{
      const {content,seq,journal}=await this.localMoveSnapshot(tx)
      return planLocalNoteMoves(content,this.boardId,sourceId,noteId,seq,journal)
    })
  }

  /** Queue before any await, so the existing HarnessCanvas writer fence
   * cannot release until this exact local operation has finished. */
  commitLocalNoteMove(plan:LocalNoteMovePlan,clientId:OpBatch["clientId"],beforeCommit:()=>void):Promise<void>{
    if(plan.boardId!==this.boardId) return Promise.reject(new Error("Local move board mismatch"))
    const engine=this.requireEngine()
    const run=this.flush().then(async()=>{
      const result=await engine.tx(["boards","snapshots","oplog","sync_meta"],async tx=>{
        const current=await this.localMoveSnapshot(tx)
        const exact=planLocalNoteMove(current.content,this.boardId,plan.sourceId,plan.noteId,current.seq,current.journal,plan.destinationId)
        if(JSON.stringify(exact)!==JSON.stringify(plan)||this.pending.length)throw new Error("Local board changed; review the move again")
        const node=current.content.nodes.find(row=>String(row.id)===plan.noteId)
        if(!node||!node.data)throw new Error("Local note unavailable")
        const batch:OpBatch={id:asBatchId(crypto.randomUUID()),clientId,ts:Date.now(),origin:"history",
          ops:[{type:"node.update",id:asNodeId(plan.noteId),patch:{data:{...node.data,parentId:plan.destinationId}},prev:{data:node.data}}]}
        const seq=plan.seq+1
        beforeCommit()
        await tx.put<OplogRecord>("oplog",{boardId:this.boardId,seq,batch})
        return {seq,batch}
      })
      this.seq=Math.max(this.seq,result.seq);this.seen.add(result.batch.id)
    })
    this.queue=run
    return run
  }

  /** Atomically commit imported document data and its validated canvas op. */
  async commitDocumentImport(doc: DocumentRecord, chunks: ChunkRecord[], expectedExistingId: string | null, batch: OpBatch | null, beforeCommit?: () => void): Promise<void> {
    const engine = this.requireEngine()
    if (doc.boardId !== this.boardId) throw new Error("Document board mismatch")
    if (chunks.length === 0 || chunks.some((c,index) => c.docId !== doc.id || c.boardId !== this.boardId || c.index!==index || c.chunkId!==doc.id+"#"+index || !c.text.trim())) throw new Error("Invalid document chunks")
    if (expectedExistingId === null && !batch) throw new Error("Fresh document import requires a canvas batch")
    if (expectedExistingId !== null && (expectedExistingId !== doc.id || batch !== null)) throw new Error("Invalid document replacement")
    // Register the whole commit in the same queue synchronously, before any
    // await. Canvas cleanup flushes this queue before releasing the writer fence.
    const run = this.flush().then(async () => {
      const seq = await engine.tx(["boards", "snapshots", "oplog", "documents", "chunks"], async t => {
        const meta = await t.get<{ kind?: string; jazzAdoptedAccountId?: string; deletedAt?: number }>("boards", this.boardId)
        if (!meta || meta.kind !== "local-only" || meta.deletedAt || meta.jazzAdoptedAccountId) throw new Error("Local board is no longer writable")
        const allDocs = await t.list<DocumentRecord>("documents", { index: "by-board", range: { lower: this.boardId, upper: this.boardId } })
        if (allDocs.some(d => d.id !== doc.id && d.title === doc.title)) throw new Error("A document with this title already exists")
        const current = allDocs.find(d => d.title === doc.title)
        if ((current?.id ?? null) !== expectedExistingId) throw new Error("Document changed during import")
        if (expectedExistingId === null && await t.get<DocumentRecord>("documents", doc.id)) throw new Error("Document id already exists")
        const snap = await t.get<SnapshotRecord>("snapshots", this.boardId)
        const baseSeq = snap?.seq ?? 0
        const tail = await t.list<OplogRecord>("oplog", { range: { lower: [this.boardId, baseSeq], upper: [this.boardId, Number.MAX_SAFE_INTEGER], lowerOpen: true } })
        const ordered = [...tail].sort((a,b) => { const x=a.serverSeq ?? Number.MAX_SAFE_INTEGER, y=b.serverSeq ?? Number.MAX_SAFE_INTEGER; return x !== y ? x-y : a.seq-b.seq })
        const scene = createCanvasStore({ initial: contentToScene(snap?.content ?? emptyContent()) })
        for (const record of ordered) scene.applyBatch({ ...record.batch, origin: "remote" })
        const durable = scene.getNode(asNodeId(doc.id))
        const namedNodes = scene.getAllNodes().filter(n => n.type === "document" &&
          (n.data as { graphUid?: string } | undefined)?.graphUid === this.boardId &&
          (n.data as { label?: { markdown?: string } } | undefined)?.label?.markdown === doc.title)
        if (expectedExistingId === null ? !!durable || namedNodes.length!==0 :
          !durable || namedNodes.length!==1 || namedNodes[0].id!==durable.id)
          throw new Error("Document canvas node is missing or mismatched")
        beforeCommit?.()
        let nextSeq: number | undefined
        if (batch) {
          const op = batch.ops.length === 1 ? batch.ops[0] : undefined
          if (batch.origin !== "history" || op?.type !== "node.add" || op.node.id !== asNodeId(doc.id) || op.node.type !== "document" || (op.node.data as { graphUid?: string } | undefined)?.graphUid !== this.boardId || (op.node.data as { label?: { markdown?: string }; properties?: { status?: {value?:string} } } | undefined)?.label?.markdown !== doc.title || (op.node.data as {properties?:{status?:{value?:string}}}|undefined)?.properties?.status?.value!=="completed") throw new Error("Invalid document node batch")
          nextSeq = tail.reduce((max,r)=>Math.max(max,r.seq),Math.max(this.seq,baseSeq)) + 1
          await t.put<OplogRecord>("oplog", { boardId: this.boardId, seq: nextSeq, batch })
        }
        const old = await t.list<ChunkRecord>("chunks", { index: "by-doc", range: { lower: doc.id, upper: doc.id } })
        for (const chunk of old) await t.delete("chunks", chunk.chunkId)
        await t.put("documents", doc)
        for (const chunk of chunks) await t.put("chunks", chunk)
        beforeCommit?.()
        return nextSeq
      })
      if (seq !== undefined && batch) { this.seq = Math.max(this.seq, seq); this.seen.add(batch.id) }
    })
    this.queue = run
    await run
  }


  constructor(boardId: string, opts: BoardPersistenceOptions = {}) {
    this.boardId = boardId
    this.engine = opts.engine ?? null
    this.dbName = opts.dbName
    this.debounceMs = opts.debounceMs ?? 50
    this.ownsEngine = !opts.engine
  }


  /** Open the engine if this instance owns one. Idempotent; a no-op when injected. */
  async init(): Promise<void> {
    if (!this.engine) this.engine = await IndexedDbEngine.open(this.dbName)
  }


  /** Wire to a live store: every local committed batch is persisted. */
  attach(store: CanvasStore): () => void {
    return store.subscribe("change", (batch) => this.record(batch))
  }


  /**
   * Persist a LOCAL committed batch (the attach 'change' path). Remote batches
   * are skipped here on purpose: the load-time hydrate is applied as a `remote`
   * batch, so persisting remote from 'change' would re-persist the whole board.
   * Genuine relay ops are persisted via `recordRemote` (called by the sync
   * coordinator), so a reload reconstructs the converged (local + remote) state.
   */
  record(batch: OpBatch): void {
    if (batch.origin === "remote" || this.seen.has(batch.id)) return
    this.enqueue(batch)
  }


  /**
   * Persist a batch received from the relay so reload includes remote edits.
   * `serverSeq` is the relay's total-order position — materialize replays by it.
   */
  recordRemote(batch: OpBatch, serverSeq?: number): void {
    this.enqueue(batch, serverSeq)
  }


  /**
   * Record the relay-assigned `serverSeq` for a local batch (called on ack).
   * Ordering the oplog by `serverSeq` at load time makes a reload converge to
   * the same state live sync did, instead of raw local-append order.
   */
  async setServerSeq(localSeq: number, serverSeq: number): Promise<void> {
    const engine = this.requireEngine()
    await engine.tx(["oplog"],async t=>{
      const rec = await t.get<OplogRecord>("oplog", [this.boardId, localSeq])
      if (!rec || rec.serverSeq !== undefined) return
      await t.put<OplogRecord>("oplog", { ...rec, serverSeq })
    })
  }


  /**
   * Remove a batch from the oplog by its local seq. Used when the relay rejects
   * a local op (e.g. read-only): the optimistic edit is rolled back in the store
   * and must not resurrect on reload.
   */
  async removeBatch(localSeq: number): Promise<void> {
    await this.requireEngine().delete("oplog", [this.boardId, localSeq])
  }


  /** Buffer a batch and schedule a debounced flush to the oplog. */
  private enqueue(batch: OpBatch, serverSeq?: number): void {
    this.pending.push({ batch, serverSeq })
    if (this.timer === null) {
      this.timer = setTimeout(() => { void this.flush().catch(() => { /* Keep pending batches for explicit retry. */ }) }, this.debounceMs)
    }
  }


  /** Resolve once all buffered + queued appends have been written. */
  async flush(): Promise<void> {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null }
    // Drain in order; a failed write retains the same immutable batch at the
    // head. Later flushes can retry without losing or overtaking it.
    const run = this.queue.catch(() => undefined).then(async () => {
      while (this.pending.length) {
        const entry=this.pending[0]
        await this.append(entry.batch,entry.serverSeq)
        this.pending.shift()
      }
    })
    this.queue=run
    await run
  }


  /** Load the board's full content, syncing internal seq + dedupe cursors. */
  async load(): Promise<BoardContent> {
    const { content, seq } = await this.materialize()
    this.seq = Math.max(this.seq,seq)
    return content
  }


  /**
   * Compact: snapshot current full content and truncate the folded oplog. Sets
   * the seq cursor to the snapshot's seq.
   */
  async compact(): Promise<void> {
    const { content, seq } = await this.materialize()
    await this.writeSnapshot(content, seq)
    this.seq = Math.max(this.seq,seq)
  }


  /**
   * Capture the current materialized base + the seq it reflects, WITHOUT
   * truncating anything. Used by local→synced promotion to snapshot exactly the
   * content shipped to the server; pair with `foldBase` once the server accepts.
   */
  async capture(): Promise<{ content: BoardContent; seq: number }> {
    return this.materialize()
  }

  /** Freeze document metadata and exact retrieval chunks with the canvas seq. */
  async captureWithDocuments(): Promise<{ content: BoardContent; seq: number; documents: AdoptionDocument[] }> {
    const result = await this.materialize(true)
    return { ...result, documents: result.documents ?? [] }
  }


  /** Freeze the canvas, document sidecars and up to two supported local transcripts
   * together. Do not change captureWithDocuments for existing callers. */
  async captureForAdoption():Promise<{content:BoardContent;seq:number;documents:AdoptionDocument[];transcript?:AdoptionTranscriptCapture}>{
    const result=await this.materialize(true,true)
    return {...result,documents:result.documents??[]}
  }

  /**
   * Write `content` as the snapshot base, truncating the oplog ONLY up to `seq`.
   * Any batch above `seq` is left in the oplog and replays on top of the base on
   * the next load. Two callers, both relying on "everything ≤ seq is already in
   * `content`, so folding it neither loses nor double-applies":
   *   - local→synced promotion: `content` is a `capture()` at `seq`; edits made
   *     during the adopt round-trip (seq' > seq) stay pending to ship via outbox.
   *   - offline materialize: `content` is the server whole-board fetch and `seq`
   *     is the full oplog height at a quiescent moment, so the whole oplog folds
   *     away (nothing replays). See `materializeBoardOffline`.
   */
  async foldBase(content: BoardContent, seq: number): Promise<void> {
    await this.writeSnapshot(content, seq)
    if (seq > this.seq) this.seq = seq
  }


  /** Close the engine if owned, and cancel any pending flush. */
  close(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (this.ownsEngine) this.engine?.close()
    this.engine = null
  }


  /**
   * Write snapshot + truncate oplog atomically (one transaction). Overridable so
   * tests can simulate a crash before commit. Protected, not for app code.
   */
  protected async writeSnapshot(content: BoardContent, seq: number): Promise<void> {
    await this.requireEngine().tx(["boards", "snapshots", "oplog"], async (t) => {
      const meta = await t.get<{ jazzAdoptedAccountId?: string }>("boards", this.boardId)
      if (meta?.jazzAdoptedAccountId) throw new Error("This board was adopted by a Jazz account and is read-only in local storage")
      const current=await t.get<SnapshotRecord>("snapshots",this.boardId)
      if(current && current.seq>seq)throw new Error("Cannot replace a newer board snapshot")
      await t.put<SnapshotRecord>("snapshots", { content, seq }, this.boardId)
      await t.delete("oplog", { lower: [this.boardId, 0], upper: [this.boardId, seq] })
    })
  }


  /** Append one batch to the oplog (assigns next seq; de-dupes by batch id). */
  private async append(batch: OpBatch, serverSeq?: number): Promise<void> {
    if(this.seen.has(batch.id))return
    const seq = await this.requireEngine().tx(["boards", "snapshots", "oplog"], async (t) => {
      const meta = await t.get<{ jazzAdoptedAccountId?: string }>("boards", this.boardId)
      if (meta?.jazzAdoptedAccountId) throw new Error("This board was adopted by a Jazz account and is read-only in local storage")
      const snap = await t.get<SnapshotRecord>("snapshots", this.boardId)
      const records = await t.list<OplogRecord>("oplog", {
        range: { lower: [this.boardId, (snap?.seq ?? 0) + 1], upper: [this.boardId, Number.MAX_SAFE_INTEGER] },
      })
      const duplicate = records.find((r) => r.batch.id === batch.id)
      if (duplicate) return undefined
      const tailSeq = records.reduce((max, r) => Math.max(max, r.seq), snap?.seq ?? 0)
      const nextSeq = Math.max(this.seq,tailSeq) + 1
      await t.put<OplogRecord>("oplog", { boardId: this.boardId, seq: nextSeq, batch, serverSeq })
      return nextSeq
    })
    if (seq === undefined) {
      this.seen.add(batch.id)
      return
    }
    this.seen.add(batch.id)
    this.seq = Math.max(this.seq, seq)
  }


  /**
   * Materialize current full content (snapshot + replayed oplog tail) and the
   * highest seq it reflects. Also seeds the dedupe set with replayed batch ids.
   */
  private async materialize(includeDocuments = false,includeTranscript=false): Promise<{ content: BoardContent; seq: number; documents?: AdoptionDocument[]; transcript?:AdoptionTranscriptCapture }> {
    const engine = this.requireEngine()
    const collections: Collection[] = ["snapshots", "oplog"]
    if (includeDocuments) collections.push("documents", "chunks")
    if(includeTranscript)collections.push("chats","chat_messages")
    const { snap, records, documents, transcript } = await engine.tx(collections, async (t) => {
      const snapshot = await t.get<SnapshotRecord>("snapshots", this.boardId)
      const baseSeq = snapshot?.seq ?? 0
      const tail = await t.list<OplogRecord>("oplog", {
        range: { lower: [this.boardId, baseSeq], upper: [this.boardId, Number.MAX_SAFE_INTEGER], lowerOpen: true },
      })
      return { snap: snapshot, records: tail, documents: includeDocuments ? await readAdoptionDocuments(t, this.boardId) : undefined,
        transcript:includeTranscript?await readAdoptionTranscript(t,this.boardId):undefined }
    })
    const base = snap?.content ?? emptyContent()
    const baseSeq = snap?.seq ?? 0
    const seq = records.length > 0 ? records[records.length - 1].seq : baseSeq
    if (records.length === 0) return { content: base, seq, ...(includeDocuments ? { documents } : {}),...(transcript?{transcript}:{}) }
    // Replay in relay (`serverSeq`) order so a reload converges the same way live
    // sync did; unacked-local ops (no `serverSeq`) sort last, then by local seq.
    // Stable within a serverSeq bucket, so all-local logs keep append order.
    const ordered = [...records].sort((a, b) => {
      const sa = a.serverSeq ?? Number.MAX_SAFE_INTEGER
      const sb = b.serverSeq ?? Number.MAX_SAFE_INTEGER
      return sa !== sb ? sa - sb : a.seq - b.seq
    })
    const store = createCanvasStore({ initial: contentToScene(base) })
    for (const r of ordered) {
      store.applyBatch({ ...r.batch, origin: "remote" })
    }
    pruneDanglingEdges(store)
    for (const r of records) this.seen.add(r.batch.id)
    this.seq = Math.max(this.seq, seq)
    return { content: readContent(store), seq, ...(includeDocuments ? { documents } : {}),...(transcript?{transcript}:{}) }
  }


  private requireEngine(): StorageEngine {
    if (!this.engine) throw new Error("BoardPersistence.init() must be called first")
    return this.engine
  }
}
