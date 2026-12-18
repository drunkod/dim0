import { getLocalStores } from "@/features/local-stores"
import { currentJazzIdentity } from "./jazz-auth-client"
import { listJazzDirectory } from "./jazz-board-directory"
import { JazzCanvasApiError, loadJazzCanvas, splitJazzCanvasEntities, type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { JazzOfflineReplica, type ReplicaIdentity } from "./jazz-offline-replica"
import { readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import type { Graph } from "../types/board"
import { offlineSheetPages,offlineSheetParent } from "./jazz-offline-sheet-page"

type ReplicaReader = Pick<JazzOfflineReplica,"read"|"list"|"remove">
type AccessDeps = {
  repository: ReplicaReader
  online: () => boolean
  boundIdentity: () => ReplicaIdentity | null
  identity: typeof currentJazzIdentity
  directory: typeof listJazzDirectory
  snapshot: typeof loadJazzCanvas
  onVerified?: (snapshot: JazzCanvasSnapshot) => void
}
async function resolveIdentity(deps: AccessDeps): Promise<ReplicaIdentity | null> {
  if (!deps.online()) return deps.boundIdentity()
  const actor = await deps.identity()
  if (!actor) return null
  const scope = { subjectId: actor.id, accountId: actor.accountId }
  return sameOfflineIdentity(scope,deps.boundIdentity()) ? scope : null
}
function stillBound(deps: AccessDeps, scope: ReplicaIdentity, online: boolean): boolean {
  return deps.online() === online && sameOfflineIdentity(scope,deps.boundIdentity())
}

/** Explicit reader only. An online rejection never falls back to local data. */
export async function listOfflineBoards(deps: AccessDeps): Promise<JazzBoardReplicaRecord[]> {
  const online = deps.online(), scope = await resolveIdentity(deps)
  if (!scope) return []
  const rows = await deps.repository.list(scope)
  if (!stillBound(deps,scope,online)) return []
  if (!online) return rows
  const authorized = new Set((await deps.directory()).map(board => board.board_id))
  if (!stillBound(deps,scope,online)) return []
  for (const row of rows) {
    if (!authorized.has(row.boardId)) await deps.repository.remove({...scope,boardId:row.boardId})
  }
  return stillBound(deps,scope,online) ? rows.filter(row => authorized.has(row.boardId)) : []
}

/** Check online access and expose the live revision for comparison, never as the saved replica. */
export async function openOfflineBoard(boardId: string, deps: AccessDeps): Promise<JazzBoardReplicaRecord | null> {
  const online = deps.online(), identity = await resolveIdentity(deps)
  if (!identity) return null
  const scope = { ...identity,boardId }
  const row = await deps.repository.read(scope)
  if (!row || !stillBound(deps,identity,online)) return null
  if (online) {
    try {
      const current = await deps.snapshot(boardId, identity.accountId)
      if(current.public_read===true){await deps.repository.remove(scope);return null}
      if (current.board_id !== boardId || !["owner","member","viewer"].includes(current.role ?? "") || !stillBound(deps, identity, online)) return null
      deps.onVerified?.(current)
    } catch (error) {
      if (error instanceof JazzCanvasApiError && (error.status === 401 || error.status === 403 || error.status === 404)) {
        await deps.repository.remove(scope)
        return null
      }
      throw error
    }
  }
  return stillBound(deps,identity,online) ? row : null
}

export async function offlineAccessDeps(): Promise<AccessDeps> {
  const { engine } = await getLocalStores()
  return { repository: new JazzOfflineReplica(engine),online:()=>navigator.onLine,boundIdentity:readOfflineIdentity,
    identity:currentJazzIdentity,directory:listJazzDirectory,snapshot:loadJazzCanvas }
}

export function offlineNodeTitle(payload: Record<string,unknown>): string {
  const label=payload.label as {markdown?:unknown}|undefined
  return typeof label?.markdown==="string"&&label.markdown.trim()?label.markdown:"Untitled"
}
export function offlineNodeBody(payload: Record<string,unknown>): string {
  const content=payload.content as {markdown?:unknown}|undefined
  return typeof content?.markdown==="string"?content.markdown:""
}
export function offlineNodeKind(payload: Record<string,unknown>): string {
  const style=payload.style as {type?:unknown}|undefined
  return typeof style?.type==="string"?style.type:""
}

/** Same root/folder projection as the live Jazz sync hook, without any writer. */
export function offlineLayer(record: JazzBoardReplicaRecord, rootId: string | null) {
  const { notes, links }=splitJazzCanvasEntities(record.snapshot)
  const sheetPages=rootId===null?[]:offlineSheetPages(record.snapshot,rootId)
  if(sheetPages.length){
    const sheet=notes.find(note=>note.id===rootId)!
    const graph:Graph={uid:record.boardId,type:"graph",nodes:[],edges:[],readonly:true,visibility:"private",createdAt:new Date(0).toISOString()}
    return {graph,nodes:sheetPages.map(row=>row.payload),parentId:offlineSheetParent(record.snapshot.entities.find(row=>row.id===rootId)!,record.snapshot)??null,title:offlineNodeTitle(sheet),sheetPages:true}
  }
  if(rootId!==null&&!notes.some(note=>note.id===rootId&&offlineNodeKind(note)==="folder"&&!Object.hasOwn(note,"sheetParentId"))) return null
  const inLayer=(item:Record<string,unknown>)=>!Object.hasOwn(item,"sheetParentId")&&(item.parentId??null)===rootId
  const nodes=notes.filter(inLayer)
  const folder=notes.find(note=>note.id===rootId)
  const graph:Graph={uid:record.boardId,type:"graph",nodes:nodes as unknown as NonNullable<Graph["nodes"]>,
    edges:links.filter(inLayer) as unknown as NonNullable<Graph["edges"]>,readonly:true,visibility:"private",createdAt:new Date(0).toISOString()}
  return {graph,nodes,parentId:typeof folder?.parentId==="string"?folder.parentId:null,
    title:folder?offlineNodeTitle(folder):record.title,sheetPages:false}
}
