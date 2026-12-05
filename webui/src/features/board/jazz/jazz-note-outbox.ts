import type { StorageEngine } from "@/features/board/persist/local/engine"
import type { JazzNoteOutboxRecord } from "@/features/board/persist/local/idb"


export type JazzNotePatch = JazzNoteOutboxRecord["patch"]
export type JazzTitleBodyPatch = { label_markdown: string; content_markdown: string }

const assetRef=/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i
const patchKeys=(patch:unknown):string[]=>patch!==null&&typeof patch==="object"&&!Array.isArray(patch)?Object.keys(patch).sort():[]
/** Exact pair, independent of property order. Empty body is valid. */
export function validJazzTitleBodyPatch(patch:unknown):patch is JazzTitleBodyPatch {
  if(patchKeys(patch).join(",")!=="content_markdown,label_markdown")return false
  const {label_markdown:title,content_markdown:body}=patch as Record<string,unknown>
  return typeof title==="string"&&!!title.trim()&&title.length<=2000&&!assetRef.test(title)&&
    typeof body==="string"&&body.length<=16000&&!assetRef.test(body)
}
/** Retain all established single-field forms; unknown multi-field shapes never dispatch. */
export function supportedJazzNotePatchShape(patch:unknown):boolean {
  const keys=patchKeys(patch)
  return keys.length===1&&["content_markdown","label_markdown","position","size"].includes(keys[0])||validJazzTitleBodyPatch(patch)
}

export type JazzConflictTextPatch = {label_markdown:string}|{content_markdown:string}|JazzTitleBodyPatch
/** Only safe ordinary text patches may be resolved. Do not reinterpret geometry or malformed legacy rows. */
export function validConflictTextPatch(patch:unknown):patch is JazzConflictTextPatch {
  if(validJazzTitleBodyPatch(patch))return true
  const keys=patchKeys(patch)
  if(keys.length!==1)return false
  const value=(patch as Record<string,unknown>)[keys[0]]
  return typeof value==="string"&&!assetRef.test(value)&&(
    keys[0]==="label_markdown"&&!!value.trim()&&value.length<=2000||
    keys[0]==="content_markdown"&&value.length<=16000)
}
export const isReviewedTextDraft=(entry:JazzNoteOutboxRecord):boolean=>entry.reviewedFrom!==undefined
export const strictTextDraft=(entry:JazzNoteOutboxRecord):boolean=>"label_markdown" in entry.patch||isReviewedTextDraft(entry)
export const validReviewedTextDraft=(entry:JazzNoteOutboxRecord):boolean=>
  typeof entry.reviewedFrom==="string"&&!!entry.reviewedFrom&&entry.reviewedFrom!==entry.requestId&&
  typeof entry.subjectId==="string"&&!!entry.subjectId&&entry.subjectId.length<=256&&validConflictTextPatch(entry.patch)

/** Compare every persisted field relevant to the reviewed conflict, including exact patch keys/values. */
export function sameTextConflict(a:JazzNoteOutboxRecord,b:JazzNoteOutboxRecord):boolean {
  return a.state==="conflict"&&b.state==="conflict"&&a.id===b.id&&a.accountBoard===b.accountBoard&&
    a.accountId===b.accountId&&a.subjectId===b.subjectId&&a.boardId===b.boardId&&a.entityId===b.entityId&&
    a.requestId===b.requestId&&a.expectedVersion===b.expectedVersion&&a.createdAt===b.createdAt&&a.reviewedFrom===b.reviewedFrom&&
    validConflictTextPatch(a.patch)&&validConflictTextPatch(b.patch)&&patchKeys(a.patch).join(",")===patchKeys(b.patch).join(",")&&
    (!("label_markdown" in a.patch)||"label_markdown" in b.patch&&a.patch.label_markdown===b.patch.label_markdown)&&
    (!("content_markdown" in a.patch)||"content_markdown" in b.patch&&a.patch.content_markdown===b.patch.content_markdown)
}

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
    const keys = patchKeys(input.patch)
    if (!supportedJazzNotePatchShape(input.patch)) {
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
    const title = keys.includes("label_markdown")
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
      if ((input.requireEmpty || exclusive || entityEntries.some((entry) => "position" in entry.patch || "size" in entry.patch || strictTextDraft(entry))) && entityEntries.length) {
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
    return entries.filter(entry => strictTextDraft(entry)
      ? typeof entry.subjectId === "string" && entry.subjectId.length > 0 && entry.subjectId === scope.subjectId
      : entry.subjectId === undefined || entry.subjectId === scope.subjectId).sort(compareEntries)
  }


  /**
   * Resolve precisely one previously reviewed conflict in one IDB transaction.
   * For Apply, the new immutable request and removal of the old row commit
   * together. Never modify/rebase a pending request, or discard a chain.
   * Caller must have freshly verified online identity, role and canonical version.
   */
  async resolveTextConflict(scope:JazzNoteOutboxScope,conflict:JazzNoteOutboxRecord,version:number,
    decision:"keep-current"|"apply-draft",requestId:string|undefined,beforeCommit:()=>void):Promise<JazzNoteOutboxRecord|null>{
    const accountBoard=accountBoardKey(scope)
    if(typeof scope.subjectId!=="string"||!scope.subjectId||scope.subjectId.length>256||
       conflict.accountBoard!==accountBoard||conflict.accountId!==scope.accountId||conflict.boardId!==scope.boardId||
       conflict.id!==JSON.stringify([scope.accountId,scope.boardId,conflict.entityId,conflict.requestId])||
       (strictTextDraft(conflict)?conflict.subjectId!==scope.subjectId:conflict.subjectId!==undefined&&conflict.subjectId!==scope.subjectId)||
       !validConflictTextPatch(conflict.patch)||conflict.state!=="conflict"||
       (isReviewedTextDraft(conflict)&&!validReviewedTextDraft(conflict))||
       !Number.isSafeInteger(version)||version<1||version>=Number.MAX_SAFE_INTEGER||
       (decision!=="keep-current"&&decision!=="apply-draft")||
       (decision==="apply-draft"&&(typeof requestId!=="string"||!requestId||requestId===conflict.requestId||requestId===conflict.reviewedFrom))||
       (decision==="keep-current"&&requestId!==undefined))
      throw new Error("Offline conflict is no longer eligible")
    return this.engine.tx(["jazz_note_outbox"],async tx=>{
      const saved=await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox",conflict.id)
      const rows=(await tx.list<JazzNoteOutboxRecord>("jazz_note_outbox",{
        index:"by-account-board",range:{lower:accountBoard,upper:accountBoard},
      })).filter(row=>row.entityId===conflict.entityId)
      if(!saved||!sameTextConflict(saved,conflict)||rows.length!==1||rows[0].id!==saved.id)
        throw new Error("Offline conflict changed; review again")
      if(decision==="keep-current"){
        beforeCommit()
        await tx.delete("jazz_note_outbox",saved.id)
        return null
      }
      const id=JSON.stringify([scope.accountId,scope.boardId,saved.entityId,requestId])
      if(await tx.get<JazzNoteOutboxRecord>("jazz_note_outbox",id))throw new Error("Offline resolution request already exists")
      const replacement:JazzNoteOutboxRecord={
        id,accountBoard,accountId:scope.accountId,subjectId:scope.subjectId,boardId:scope.boardId,entityId:saved.entityId,
        expectedVersion:version,requestId:requestId!,patch:structuredClone(saved.patch),state:"pending",createdAt:Date.now(),
        reviewedFrom:saved.requestId,
      }
      beforeCommit()
      await tx.put("jazz_note_outbox",replacement)
      await tx.delete("jazz_note_outbox",saved.id)
      return replacement
    })
  }

  /** Remove an entry only after a confirmed matching Jazz receipt. */
  async acknowledge(entry: JazzNoteOutboxRecord, receipt: {
    id: string
    version: number
    requestId?: string
    previousVersion?: number
    updatedBy?: string
    boardId?: string
    kind?: string
    payload?: Record<string,unknown>
    receiptId?:string
    eventId?:string
    replayed?:boolean
  }): Promise<void> {
    if(isReviewedTextDraft(entry)&&(!validReviewedTextDraft(entry)||receipt.boardId!==entry.boardId||receipt.kind!=="node"||
      receipt.payload?.id!==entry.entityId||receipt.payload.graphUid!==entry.boardId||receipt.payload.version!==receipt.version||
      ("label_markdown" in entry.patch&&(receipt.payload.label as {markdown?:unknown}|undefined)?.markdown!==entry.patch.label_markdown)||
      ("content_markdown" in entry.patch&&(receipt.payload.content as {markdown?:unknown}|undefined)?.markdown!==entry.patch.content_markdown)||
      typeof receipt.receiptId!=="string"||!receipt.receiptId||typeof receipt.eventId!=="string"||!receipt.eventId||typeof receipt.replayed!=="boolean"))
      throw new Error("Jazz note patch receipt does not match the journal entry")
    if ("label_markdown" in entry.patch && "content_markdown" in entry.patch &&
        (!validJazzTitleBodyPatch(entry.patch) || receipt.boardId!==entry.boardId || receipt.kind!=="node" ||
         receipt.payload?.id!==entry.entityId || receipt.payload.graphUid!==entry.boardId || receipt.payload.version!==receipt.version ||
         (receipt.payload.label as {markdown?:unknown}|undefined)?.markdown!==entry.patch.label_markdown ||
         (receipt.payload.content as {markdown?:unknown}|undefined)?.markdown!==entry.patch.content_markdown)) {
      throw new Error("Jazz note patch receipt does not match the journal entry")
    }
    if (receipt.id !== entry.entityId || receipt.version !== entry.expectedVersion + 1 ||
        (strictTextDraft(entry) && (receipt.previousVersion !== entry.expectedVersion || receipt.updatedBy !== entry.accountId)) ||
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
      const sameKeys=patchKeys(saved.patch).join(",")===patchKeys(entry.patch).join(",")
      const samePayload = sameKeys && (
        "label_markdown" in saved.patch && "content_markdown" in saved.patch
          ? validJazzTitleBodyPatch(saved.patch) && validJazzTitleBodyPatch(entry.patch) &&
            saved.patch.label_markdown===entry.patch.label_markdown && saved.patch.content_markdown===entry.patch.content_markdown
          : "content_markdown" in saved.patch && "content_markdown" in entry.patch
            ? saved.patch.content_markdown === entry.patch.content_markdown
            : "label_markdown" in saved.patch && "label_markdown" in entry.patch
              ? saved.patch.label_markdown === entry.patch.label_markdown
              : "position" in saved.patch && "position" in entry.patch ?
                saved.patch.position.x === entry.patch.position.x && saved.patch.position.y === entry.patch.position.y
                : "size" in saved.patch && "size" in entry.patch &&
                  saved.patch.size.width === entry.patch.size.width && saved.patch.size.height === entry.patch.size.height)
      const sameEntry = saved.expectedVersion === entry.expectedVersion &&
        saved.requestId === entry.requestId &&
        saved.accountId === entry.accountId && saved.boardId === entry.boardId && saved.entityId === entry.entityId &&
        saved.subjectId === entry.subjectId && saved.reviewedFrom === entry.reviewedFrom &&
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
