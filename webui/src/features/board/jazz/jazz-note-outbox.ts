import type { StorageEngine } from "@/features/board/persist/local/engine"
import type { JazzNoteOutboxRecord } from "@/features/board/persist/local/idb"


export type JazzNotePatch = { content_markdown: string } | { label_markdown: string } | { position: { x: number; y: number } } | { size: { width: number; height: number } }

export type JazzNoteOutboxScope = {
  accountId: string
  boardId: string
  subjectId?: string
}


const accountBoardKey = ({ accountId, boardId }: JazzNoteOutboxScope) =>
  JSON.stringify([accountId, boardId])


const compareEntries = (a: JazzNoteOutboxRecord, b: JazzNoteOutboxRecord): number =>
  a.entityId.localeCompare(b.entityId) ||
  a.expectedVersion - b.expectedVersion ||
  a.createdAt - b.createdAt ||
  a.requestId.localeCompare(b.requestId)


/** Persist immutable, account-scoped Markdown patches until Jazz confirms or conflicts. */
export class JazzNoteOutbox {
  private readonly engine: StorageEngine


  constructor(engine: StorageEngine) {
    this.engine = engine
  }


  /** Journal a body edit before the caller starts its network debounce. */
  async enqueue(input: JazzNoteOutboxScope & {
    entityId: string
    baseVersion: number
    requestId: string
    patch: JazzNotePatch
    requireEmpty?: boolean
    beforeCommit?: () => void
  }): Promise<JazzNoteOutboxRecord> {
    const keys = input.patch && typeof input.patch === "object" ? Object.keys(input.patch) : []
    if (keys.length !== 1 || (keys[0] !== "content_markdown" && keys[0] !== "label_markdown" && keys[0] !== "position" && keys[0] !== "size")) {
      throw new Error("Invalid Jazz note patch")
    }
    if (keys[0] === "position") {
      const position = (input.patch as { position: unknown }).position
      if (!position || typeof position !== "object" || Array.isArray(position) ||
          Object.keys(position).sort().join(",") !== "x,y" ||
          !Number.isFinite((position as { x: unknown }).x) || !Number.isFinite((position as { y: unknown }).y)) {
        throw new Error("Invalid Jazz note position")
      }
    }
    if (keys[0] === "size") {
      const size = (input.patch as { size: unknown }).size
      if (!size || typeof size !== "object" || Array.isArray(size) ||
          Object.keys(size).sort().join(",") !== "height,width" ||
          !Number.isFinite((size as { width: unknown }).width) || !Number.isFinite((size as { height: unknown }).height) ||
          (size as { width: number }).width < 1 || (size as { width: number }).width > 10000 ||
          (size as { height: number }).height < 1 || (size as { height: number }).height > 10000) {
        throw new Error("Invalid Jazz note size")
      }
    }
    if (keys[0] === "content_markdown" && typeof (input.patch as {content_markdown:unknown}).content_markdown !== "string") {
      throw new Error("Invalid Jazz Markdown patch")
    }
    const title = keys[0] === "label_markdown"
    if (title) {
      const markdown = (input.patch as {label_markdown:unknown}).label_markdown
      if (typeof input.subjectId !== "string" || !input.subjectId || input.subjectId.length > 256 ||
          typeof markdown !== "string" || !markdown.trim() || markdown.length > 2000 ||
          /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(markdown)) {
        throw new Error("Invalid Jazz note title")
      }
    }
    const accountBoard = accountBoardKey(input)
    const id = JSON.stringify([input.accountId, input.boardId, input.entityId, input.requestId])
    return this.engine.tx(["jazz_note_outbox"], async (tx) => {
      if (await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox", id)) {
        throw new Error("Jazz note journal entry already exists")
      }
      const entries = await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox", {
        index: "by-account-board",
        range: { lower: accountBoard, upper: accountBoard },
      })
      const entityEntries = entries.filter((entry) => entry.entityId === input.entityId)
      const exclusive = title || keys[0] === "position" || keys[0] === "size"
      if ((input.requireEmpty || exclusive || entityEntries.some((entry) => "position" in entry.patch || "size" in entry.patch || "label_markdown" in entry.patch)) && entityEntries.length) {
        throw new Error("Jazz note draft already exists")
      }
      const expectedVersion = entityEntries.length
        ? Math.max(...entityEntries.map((entry) => entry.expectedVersion)) + 1
        : input.baseVersion
      const entry: JazzNoteOutboxRecord = {
        id,
        accountBoard,
        accountId: input.accountId,
        ...(title ? {subjectId: input.subjectId!} : {}),
        boardId: input.boardId,
        entityId: input.entityId,
        expectedVersion,
        requestId: input.requestId,
        patch: structuredClone(input.patch),
        state: "pending",
        createdAt: Date.now(),
      }
      input.beforeCommit?.()
      await tx.put("jazz_note_outbox", entry)
      return entry
    })
  }


  /** Return durable drafts and pending operations in deterministic per-note order. */
  async list(scope: JazzNoteOutboxScope): Promise<JazzNoteOutboxRecord[]> {
    const key = accountBoardKey(scope)
    const entries = await this.engine.list<JazzNoteOutboxRecord>("jazz_note_outbox", {
      index: "by-account-board",
      range: { lower: key, upper: key },
    })
    return entries.filter(entry => "label_markdown" in entry.patch
      ? typeof entry.subjectId === "string" && entry.subjectId.length > 0 && entry.subjectId === scope.subjectId
      : entry.subjectId === undefined || entry.subjectId === scope.subjectId).sort(compareEntries)
  }


  /** Remove an entry only after a confirmed matching Jazz receipt. */
  async acknowledge(entry: JazzNoteOutboxRecord, receipt: {
    id: string
    version: number
    requestId?: string
    previousVersion?: number
    updatedBy?: string
  }): Promise<void> {
    if (receipt.id !== entry.entityId || receipt.version !== entry.expectedVersion + 1 ||
        ("label_markdown" in entry.patch && (receipt.previousVersion !== entry.expectedVersion || receipt.updatedBy !== entry.accountId)) ||
        (receipt.requestId !== undefined && receipt.requestId !== entry.requestId) ||
        (receipt.previousVersion !== undefined && receipt.previousVersion !== entry.expectedVersion) ||
        (receipt.updatedBy !== undefined && receipt.updatedBy !== entry.accountId)) {
      throw new Error("Jazz note patch receipt does not match the journal entry")
    }
    await this.engine.tx(["jazz_note_outbox"], async (tx) => {
      const saved = await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox", entry.id)
      if (!saved) return
      const key = accountBoardKey(saved)
      const entries = (await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox", {
        index: "by-account-board",
        range: { lower: key, upper: key },
      })).filter((candidate) => candidate.entityId === saved.entityId).sort(compareEntries)
      const samePayload = "content_markdown" in saved.patch && "content_markdown" in entry.patch
        ? saved.patch.content_markdown === entry.patch.content_markdown
        : "label_markdown" in saved.patch && "label_markdown" in entry.patch
          ? saved.patch.label_markdown === entry.patch.label_markdown
        : "position" in saved.patch && "position" in entry.patch ?
          saved.patch.position.x === entry.patch.position.x && saved.patch.position.y === entry.patch.position.y
          : "size" in saved.patch && "size" in entry.patch &&
            saved.patch.size.width === entry.patch.size.width && saved.patch.size.height === entry.patch.size.height
      const sameEntry = saved.expectedVersion === entry.expectedVersion &&
        saved.requestId === entry.requestId &&
        saved.accountId === entry.accountId && saved.boardId === entry.boardId && saved.entityId === entry.entityId &&
        saved.subjectId === entry.subjectId &&
        samePayload
      if (saved.state !== "pending" || entries[0]?.id !== saved.id || !sameEntry) {
        throw new Error("Jazz note patch receipt does not match the journal entry")
      }
      await tx.delete("jazz_note_outbox", saved.id)
    })
  }


  /** Keep a stale draft available for recovery instead of rebasing over another writer. */
  async markConflict(entry: JazzNoteOutboxRecord): Promise<void> {
    await this.engine.tx(["jazz_note_outbox"], async (tx) => {
      const saved = await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox", entry.id)
      if (!saved) return
      await tx.put("jazz_note_outbox", { ...saved, state: "conflict" })
    })
  }
}
