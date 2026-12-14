/**
 * Local board registry (A2) — board metadata + per-device view state.
 *
 * Stores `BoardMeta` (the local board index, incl. local-only boards) and
 * `BoardView` (camera/selection, per device) via the `StorageEngine` port. Board
 * *content* lives in the snapshot/oplog stores driven by `BoardPersistence`;
 * `deleteBoard` cascades those in one transaction — metadata, view, snapshot +
 * oplog, chats + messages, uploaded documents + chunks, and the sync cursor
 * (`sync_meta`). One known gap: per-widget `mini_app_state` (keyed by noteId, no
 * by-board index) is not yet cascaded — a storage leak tracked as a follow-up,
 * not data loss.
 *
 * Engine ownership: if no engine is injected the registry opens and owns one
 * (self-contained lifecycle via `init`/`close`); when the composition root
 * injects a shared engine, `close` leaves it open for the owner to release.
 */
import { v4 as uuidv4 } from "uuid"
import type { BoardContent, BoardMeta, BoardView } from "@/features/board/model"
import { IndexedDbEngine } from "./indexeddb-engine"
import { emptyContent, replayCanvasTail } from "./codec"
import type { Collection, StorageEngine } from "./engine"
import { readAdoptionDocuments, type AdoptionDocument } from "./adoption-documents"
import type { OplogRecord, SnapshotRecord, DocumentRecord } from "./idb"
import { readAdoptionTranscript, stableAdoptionTranscript as stableCapture, type AdoptionTranscriptCapture } from "./adoption-transcript"


export type BoardRegistryOptions = { engine?: StorageEngine; dbName?: string }

type JazzAdoptionMeta = { jazzAdoption?: unknown }

/** Return whether a durable adoption journal still needs an explicit retry. */
export async function pendingJazzAdoptionIds(engine: StorageEngine): Promise<Set<string>> {
  const rows = await engine.list<{ boardId: string } & JazzAdoptionMeta>("sync_meta")
  return new Set(rows.filter(row => row.jazzAdoption).map(row => row.boardId))
}


// Every store a board's data spans — the cascade-delete transaction covers all.
const BOARD_COLLECTIONS: Collection[] = [
  "boards", "views", "snapshots", "oplog", "chats", "chat_messages", "documents", "chunks", "sync_meta", "snapshot_meta",
]


/** Build a fresh local-only board's metadata. `now` is epoch ms (injectable). */
export const newLocalBoard = (title: string, now: number): BoardMeta => ({
  id: uuidv4(),
  title,
  kind: "local-only",
  visibility: "private",
  createdAt: now,
  updatedAt: now,
})


export class BoardRegistry {
  private engine: StorageEngine | null
  private readonly dbName?: string
  private readonly ownsEngine: boolean


  constructor(opts: BoardRegistryOptions = {}) {
    this.engine = opts.engine ?? null
    this.dbName = opts.dbName
    this.ownsEngine = !opts.engine
  }


  /** Open the database if this registry owns its engine. Idempotent. */
  async init(): Promise<void> {
    if (!this.engine) this.engine = await IndexedDbEngine.open(this.dbName)
  }


  /** Insert or replace a board's metadata. */
  async createBoard(meta: BoardMeta): Promise<void> {
    await this.requireEngine().tx(["boards", "sync_meta"], async (t) => {
      const current = await t.get<BoardMeta>("boards", meta.id)
      if (current?.jazzAdoptedAccountId || await hasPendingJournal(t, meta.id)) return
      await t.put("boards", meta)
    })
  }


  /** Fetch one board's metadata. */
  async getBoard(id: string): Promise<BoardMeta | undefined> {
    return this.requireEngine().get<BoardMeta>("boards", id)
  }


  /** List all non-deleted boards (the local board index). */
  async listBoards(): Promise<BoardMeta[]> {
    const all = await this.requireEngine().list<BoardMeta>("boards")
    return all.filter((b) => !b.deletedAt)
  }


  /** Rename a board (no-op if it doesn't exist). Used by describe_board auto-label. */
  async renameBoard(id: string, title: string, now: number = Date.now()): Promise<void> {
    const engine = this.requireEngine()
    await engine.tx(["boards", "sync_meta"], async (t) => {
      const existing = await t.get<BoardMeta>("boards", id)
      if (!existing || existing.jazzAdoptedAccountId) return
      if (await hasPendingJournal(t, id)) throw new Error("Sync is pending. Resume sync before renaming this board.")
      await t.put("boards", { ...existing, title, updatedAt: now })
    })
  }


  /**
   * Store the derived board purpose + its drift baseline (wall-clock + oplog seq
   * at derive time). No-op if the board doesn't exist. `updatedAt` is left as-is —
   * a purpose derive is not a user-facing edit.
   */
  async setBoardContext(
    id: string,
    context: string,
    fingerprint: { derivedAt: number; deriveSeq: number },
  ): Promise<void> {
    const engine = this.requireEngine()
    await engine.tx(["boards"], async (t) => {
      const existing = await t.get<BoardMeta>("boards", id)
      if (!existing || existing.jazzAdoptedAccountId) return
      await t.put("boards", {
        ...existing,
        context,
        contextDerivedAt: fingerprint.derivedAt,
        contextDeriveSeq: fingerprint.deriveSeq,
      })
    })
  }


  /**
   * Set which collab client a synced board mounts (`legacy` | `v2`). No-op if
   * the board doesn't exist. Flipped when a board is promoted local → synced.
   */
  async setSyncEngine(
    id: string,
    syncEngine: "legacy" | "v2",
    now: number = Date.now(),
  ): Promise<void> {
    const engine = this.requireEngine()
    await engine.tx(["boards", "sync_meta"], async (t) => {
      const existing = await t.get<BoardMeta>("boards", id)
      if (!existing || existing.jazzAdoptedAccountId || await hasPendingJournal(t, id)) return
      await t.put("boards", { ...existing, syncEngine, updatedAt: now })
    })
  }


  /**
   * Promote a local board to synced: set `kind=synced`, the collab engine, and
   * the owner. No-op if the board doesn't exist. Called after the adopt endpoint
   * accepts the board (local → synced). Keeps the id + content unchanged.
   */
  async markSynced(
    id: string,
    opts: { syncEngine: "legacy" | "v2"; ownerId: string },
    now: number = Date.now(),
  ): Promise<void> {
    const engine = this.requireEngine()
    await engine.tx(["boards", "sync_meta"], async (t) => {
      const existing = await t.get<BoardMeta>("boards", id)
      if (!existing || existing.jazzAdoptedAccountId || await hasPendingJournal(t, id)) return
      await t.put("boards", {
        ...existing,
        kind: "synced",
        syncEngine: opts.syncEngine,
        ownerId: opts.ownerId,
        updatedAt: now,
      })
    })
  }


  /** Atomically mark a frozen local board as adopted by its Jazz account. */
  async markJazzAdopted(
    id: string,
    opts: {
      actorId: string
      title: string
      expectedSeq: number
      expectedContent?: BoardContent
      expectedDocuments?: AdoptionDocument[]
      expectedTranscript?: AdoptionTranscriptCapture
    },
    now: number = Date.now(),
  ): Promise<BoardMeta> {
    return this.requireEngine().tx(["boards", "snapshots", "oplog", "sync_meta", "chats", "chat_messages", "documents", "chunks"], async (t) => {
      const meta = await t.get<BoardMeta>("boards", id)
      if (!meta || meta.kind !== "local-only" || meta.jazzAdoptedAccountId) throw new Error("Board is no longer an adoptable local board")
      if (meta.title !== opts.title) throw new Error("Board title changed during promotion; retry with the current title")
      const snapshot = await t.get<SnapshotRecord>("snapshots", id)
      const ops = await t.list<OplogRecord>("oplog", { range: { lower: [id, 0], upper: [id, Number.MAX_SAFE_INTEGER] } })
      const highestSeq = Math.max(snapshot?.seq ?? 0, ...ops.map((op) => op.seq))
      if (highestSeq !== opts.expectedSeq) throw new Error("Board changed during promotion; retry with the latest board contents")
      // foldBase can replace a snapshot without advancing the sequence. Recheck
      // the exact materialized content in this transaction, not before it.
      if (opts.expectedContent) {
        const tail = ops.filter(op => op.seq > (snapshot?.seq ?? 0))
        const current = replayCanvasTail(snapshot?.content ?? emptyContent(), tail)
        // Ignore object-key order, but preserve node, edge and frame order.
        if (stableCapture(current) !== stableCapture(opts.expectedContent))
          throw new Error("Board content changed during promotion; your board is still local")
      }
      const transcript=await readAdoptionTranscript(t,id)
      if (stableCapture(transcript) !== stableCapture(opts.expectedTranscript))
        throw new Error("Local assistant transcripts changed during promotion; original conversation retained")
      const documents = await t.list<DocumentRecord>("documents", { index: "by-board", range: { lower: id, upper: id } })
      if (opts.expectedDocuments) {
        const captured=await readAdoptionDocuments(t,id)
        if(JSON.stringify(captured)!==JSON.stringify(opts.expectedDocuments))throw new Error("Local documents changed during promotion")
      } else {
        const chunks=await t.list("chunks",{index:"by-board",range:{lower:id,upper:id}})
        if(documents.length||chunks.length)throw new Error("Boards with uploaded documents cannot be promoted yet")
      }
      const adopted: BoardMeta = { ...meta, kind: "synced", ownerId: opts.actorId, jazzAdoptedAccountId: opts.actorId, syncEngine: undefined, updatedAt: now }
      await t.put("boards", adopted)
      return adopted
    }, { guardCutover: true })
  }


  /** Store a board's thumbnail (a data URL). No-op if the board doesn't exist. */
  async setThumbnail(id: string, thumbnail: string, now: number = Date.now()): Promise<void> {
    const engine = this.requireEngine()
    await engine.tx(["boards"], async (t) => {
      const existing = await t.get<BoardMeta>("boards", id)
      if (!existing || existing.jazzAdoptedAccountId) return
      await t.put("boards", { ...existing, thumbnail, updatedAt: now })
    })
  }


  /** Delete a board and ALL its data (meta + view + content + chats + messages) atomically. */
  async deleteBoard(id: string): Promise<void> {
    await this.requireEngine().tx(BOARD_COLLECTIONS, async (t) => {
      const meta = await t.get<BoardMeta>("boards", id)
      if (meta?.jazzAdoptedAccountId) return
      if (await hasPendingJournal(t, id)) throw new Error("Sync is pending. Resume sync before deleting this board.")
      await t.delete("boards", id)
      await t.delete("views", id)
      await t.delete("snapshots", id)
      await t.delete("oplog", { lower: [id, 0], upper: [id, Number.MAX_SAFE_INTEGER] })
      // Cascade the sync cursor. Leaving it behind is a silent data-loss trap: if
      // the same board id is later re-hydrated (a synced board deleted locally then
      // re-opened), a stale `syncedSeq` makes fresh low-seq edits look already-acked
      // (`outbox.pending()` skips seq <= cursor) → they're never sent to the relay.
      await t.delete("sync_meta", id)
      // Cascade the agent snapshot cursor for the same reason: a stale `seenSeq`
      // on a re-hydrated same-id board would omit fresh low-seq edits from the
      // snapshot's "recent changes" until the seq passes the stale value.
      await t.delete("snapshot_meta", id)
      // Cascade the board's chats and their message transcripts.
      const chats = await t.list<{ id: string }>("chats", { index: "by-board", range: { lower: id, upper: id } })
      for (const chat of chats) {
        await t.delete("chat_messages", { lower: [chat.id, ""], upper: [chat.id, "￿"] })
        await t.delete("chats", chat.id)
      }
      // Cascade the board's uploaded documents + their retrieval chunks.
      const docs = await t.list<{ id: string }>("documents", { index: "by-board", range: { lower: id, upper: id } })
      for (const doc of docs) await t.delete("documents", doc.id)
      const chunks = await t.list<{ chunkId: string }>("chunks", { index: "by-board", range: { lower: id, upper: id } })
      for (const chunk of chunks) await t.delete("chunks", chunk.chunkId)
    })
  }


  /** Persist per-device view state (camera/selection) for a board. */
  async saveView(id: string, view: BoardView): Promise<void> {
    await this.requireEngine().tx(["boards", "views"], async (t) => {
      const meta = await t.get<BoardMeta>("boards", id)
      if (meta?.jazzAdoptedAccountId) return
      await t.put("views", view, id)
    })
  }


  /** Load per-device view state, or undefined if none saved. */
  async loadView(id: string): Promise<BoardView | undefined> {
    return this.requireEngine().get<BoardView>("views", id)
  }


  /** Release the engine if owned; a no-op for an injected (shared) engine. */
  close(): void {
    if (this.ownsEngine) this.engine?.close()
    this.engine = null
  }


  private requireEngine(): StorageEngine {
    if (!this.engine) throw new Error("BoardRegistry.init() must be called first")
    return this.engine
  }
}

/** Check the journal in the same transaction as a metadata mutation. */
async function hasPendingJournal(tx: import("./engine").Txn, id: string): Promise<boolean> {
  const meta = await tx.get<{ jazzAdoption?: unknown }>("sync_meta", id)
  return Boolean(meta?.jazzAdoption)
}
