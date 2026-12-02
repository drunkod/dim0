import type { StorageEngine } from "../persist/local/engine"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { splitJazzCanvasEntities, type JazzCanvasSnapshot } from "./jazz-canvas-api"

export type ReplicaIdentity = { subjectId: string; accountId: string }
export type ReplicaScope = ReplicaIdentity & { boardId: string }
const store = "jazz_board_replicas" as const
const key = (scope: ReplicaScope) => JSON.stringify([scope.subjectId,scope.accountId,scope.boardId])
const eq = (accountId: string) => ({ lower: accountId, upper: accountId })
const validId = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 256
const validScope = (scope: ReplicaScope) => validId(scope.subjectId) && validId(scope.accountId) && validId(scope.boardId)

function validate(scope: ReplicaScope, title: string, snapshot: JazzCanvasSnapshot) {
  if (!validScope(scope) || typeof title !== "string" || !title.trim() || title.length > 80 ||
      !snapshot || snapshot.board_id !== scope.boardId || !Array.isArray(snapshot.entities) ||
      !["owner","member","viewer"].includes(snapshot.role ?? "")) throw new Error("Invalid offline board snapshot")
  const ids = new Set<string>()
  for (const entity of snapshot.entities) {
    if (!entity || !validId(entity.id) || ids.has(entity.id) || entity.boardId !== scope.boardId ||
        !Number.isSafeInteger(entity.version) || entity.version < 1 || !validId(entity.updatedBy) ||
        (entity.kind !== "node" && entity.kind !== "link") || !entity.payload ||
        entity.payload.id !== entity.id || entity.payload.graphUid !== scope.boardId)
      throw new Error("Invalid offline canvas entity")
    ids.add(entity.id)
  }
  splitJazzCanvasEntities(snapshot)
  if (new TextEncoder().encode(JSON.stringify(snapshot)).byteLength > 8*1024*1024)
    throw new Error("Offline snapshot exceeds the device limit")
}
function readRecord(record: JazzBoardReplicaRecord | undefined, scope: ReplicaScope): JazzBoardReplicaRecord | null {
  if (!record || record.id !== key(scope) || record.subjectId !== scope.subjectId ||
      record.accountId !== scope.accountId || record.boardId !== scope.boardId ||
      !Number.isSafeInteger(record.downloadedAt) || record.downloadedAt < 0) return null
  try { validate(scope,record.title,record.snapshot); return structuredClone(record) }
  catch { return null }
}

/** Explicit, device-local read replica. This repository does not establish
 * authentication, grant write access, or modify the canonical Jazz outbox. */
export class JazzOfflineReplica {
  private readonly engine: StorageEngine
  constructor(engine: StorageEngine) { this.engine=engine }
  async save(scope: ReplicaScope, title: string, snapshot: JazzCanvasSnapshot): Promise<void> {
    validate(scope,title,snapshot)
    const record: JazzBoardReplicaRecord = { ...scope,id:key(scope),title,downloadedAt:Date.now(),snapshot:structuredClone(snapshot) }
    await this.engine.put(store,record)
  }
  async read(scope: ReplicaScope): Promise<JazzBoardReplicaRecord | null> {
    if (!validScope(scope)) return null
    return readRecord(await this.engine.get<JazzBoardReplicaRecord>(store,key(scope)),scope)
  }
  async list(identity: ReplicaIdentity): Promise<JazzBoardReplicaRecord[]> {
    if (!validId(identity.accountId) || !validId(identity.subjectId)) return []
    const rows=await this.engine.list<JazzBoardReplicaRecord>(store,{index:"by-account",range:eq(identity.accountId)})
    return rows.flatMap(row=>{
      const valid=readRecord(row,{...identity,boardId:row.boardId})
      return valid?[valid]:[]
    }).sort((a,b)=>a.boardId.localeCompare(b.boardId))
  }
  async remove(scope: ReplicaScope): Promise<void> {
    if (validScope(scope)) await this.engine.delete(store,key(scope))
  }
  async clearIdentity(identity: ReplicaIdentity): Promise<void> {
    if (!validId(identity.accountId) || !validId(identity.subjectId)) return
    await this.engine.tx([store],async tx=>{
      const rows=await tx.list<JazzBoardReplicaRecord>(store,{index:"by-account",range:eq(identity.accountId)})
      for(const row of rows) if(row.subjectId===identity.subjectId&&row.accountId===identity.accountId&&
        row.id===key({...identity,boardId:row.boardId})) await tx.delete(store,row.id)
    })
  }
}
