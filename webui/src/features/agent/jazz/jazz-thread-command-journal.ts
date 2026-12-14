import type { JazzChatScope } from "./jazz-chat-history"

export type JazzThreadCommand =
  | { threadId: string; scopeKey: string; expectedVersion: number; requestId: string; change: { kind: "merge"; messages: unknown[] } }
  | { threadId: string; scopeKey: string; expectedVersion: number; requestId: string; change: { kind: "rename"; label: string } }
  | { threadId: string; scopeKey: string; expectedVersion: number; requestId: string; change: { kind: "delete" } }
  | { threadId: string; scopeKey: string; expectedVersion: number; requestId: string; change: { kind: "attach"; boardId: string | null } }
  | { threadId: string; scopeKey: string; requestId: string; change: { kind: "create"; label: string; attachedBoardId?: string } }

export type PendingJazzCommand = { key: string; subjectId: string; accountId: string; boardId: string; threadId: string; requestId: string; body: string; command: JazzThreadCommand }

const DB_NAME = "dim0-jazz-thread-commands-v1"
const STORE = "pending"
const keyFor = (scope: JazzChatScope, threadId: string, requestId: string) => [scope.subjectId, scope.accountId, scope.boardId, threadId, requestId].map(encodeURIComponent).join("/")

/** Open the private command journal without changing shared engine storage. */
function openJournal(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"))
  })
}

/** Store the exact strict route body, not the journal's local scope metadata. */
export function jazzCommandWireBody(command:JazzThreadCommand):string {
  const {threadId,scopeKey,requestId,change}=command
  return change.kind==="create"
    ? JSON.stringify({threadId,scopeKey,label:change.label,requestId,...(change.attachedBoardId?{attachedBoardId:change.attachedBoardId}:{})})
    : JSON.stringify({threadId,expectedVersion:"expectedVersion" in command?command.expectedVersion:undefined,requestId,change})
}

// The strict mutation route and the thread service measure the untrimmed JS string.
const MAX_THREAD_LABEL_LENGTH = 120
function isOversizedBoardRename(scope: JazzChatScope, command: JazzThreadCommand): boolean {
  const change = command?.change
  return scope.boardId !== "global" && change?.kind === "rename" &&
    typeof change.label === "string" && change.label.length > MAX_THREAD_LABEL_LENGTH
}

/** Older clients journaled impossible renames before the server rejected them.
 * Remove only an exact local match in the same transaction, never other pending work. */
async function readAndRepairJournal(store: IDBObjectStore, scope: JazzChatScope): Promise<PendingJazzCommand[]> {
  const entries = await requestResult(store.getAll()) as PendingJazzCommand[]
  return entries.filter(entry => {
    const { command, threadId, requestId } = entry
    if (!isOversizedBoardRename(scope, command)) return true
    const exactMatch = entry.subjectId === scope.subjectId && entry.accountId === scope.accountId &&
      entry.boardId === scope.boardId && command.scopeKey === scope.boardId &&
      typeof threadId === "string" && typeof requestId === "string" &&
      command.threadId === threadId && command.requestId === requestId &&
      entry.key === keyFor(scope, threadId, requestId) && entry.body === jazzCommandWireBody(command)
    if (exactMatch) store.delete(entry.key)
    return !exactMatch
  })
}

/** Persist one immutable serialized command before any network request. */
export async function journalJazzCommand(scope: JazzChatScope, command: JazzThreadCommand): Promise<PendingJazzCommand> {
  if(command.scopeKey!==scope.boardId)throw new Error("Conversation scope mismatch")
  if (isOversizedBoardRename(scope, command)) throw new Error(`Conversation name cannot exceed ${MAX_THREAD_LABEL_LENGTH} characters`)
  const key = keyFor(scope, command.threadId, command.requestId)
  const immutable = structuredClone(command)
  const body = jazzCommandWireBody(immutable)
  const entry = { key, subjectId: scope.subjectId, accountId: scope.accountId, boardId: scope.boardId, threadId: command.threadId, requestId: command.requestId, body, command: immutable }
  const db = await openJournal()
  try {
    const tx = db.transaction(STORE, "readwrite")
    const store = tx.objectStore(STORE)
    const done=transactionComplete(tx)
    const entries = await readAndRepairJournal(store, scope)
    const existing=entries.find(row=>row.key===key)
    if (existing && existing.body !== entry.body) { await done;throw new Error("Journal command is immutable") }
    const blocked=entries.some(row=>row.key!==key&&row.subjectId===scope.subjectId&&row.accountId===scope.accountId&&row.boardId===scope.boardId&&
      (row.threadId===command.threadId||(command.change.kind==="create"&&row.command.change.kind==="create")))
    if(blocked){await done;throw new Error("A previous immutable command is pending")}
    if (!existing) store.add(entry)
    await done
    return structuredClone(existing ?? entry)
  } finally { db.close() }
}

/** Read pending commands only for the exact authenticated board scope. */
export async function listPendingJazzCommands(scope: JazzChatScope): Promise<PendingJazzCommand[]> {
  const db = await openJournal()
  try {
    const tx = db.transaction(STORE, scope.boardId === "global" ? "readonly" : "readwrite")
    const done=transactionComplete(tx)
    const entries = await readAndRepairJournal(tx.objectStore(STORE), scope)
    await done
    return entries.filter(entry => entry.subjectId === scope.subjectId && entry.accountId === scope.accountId && entry.boardId === scope.boardId).map(entry => structuredClone(entry))
  } finally { db.close() }
}

/** Remove only the exact durable command after a confirmed matching response. */
export async function clearPendingJazzCommand(entry: PendingJazzCommand): Promise<void> {
  const db = await openJournal()
  try {
    const tx = db.transaction(STORE, "readwrite")
    const store = tx.objectStore(STORE)
    const done=transactionComplete(tx)
    const current = await requestResult(store.get(entry.key)) as PendingJazzCommand | undefined
    if (current?.body === entry.body) store.delete(entry.key)
    await done
  } finally { db.close() }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed")) })
}

function transactionComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed")) })
}
