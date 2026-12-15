import type { StorageEngine } from "../persist/local/engine"
import type { JazzBoardReplicaRecord, JazzOfflineAsset } from "../persist/local/idb"
import { splitJazzCanvasEntities, type JazzCanvasSnapshot } from "./jazz-canvas-api"

export type ReplicaIdentity = { subjectId: string; accountId: string }
export type ReplicaScope = ReplicaIdentity & { boardId: string }
// Scoped notification when an authenticated replay discovers board access loss.
export const offlineReplicaAccessLostEvent="dim0:offline-replica-access-lost"
const store = "jazz_board_replicas" as const
const key = (scope: ReplicaScope) => JSON.stringify([scope.subjectId,scope.accountId,scope.boardId])
const eq = (accountId: string) => ({ lower: accountId, upper: accountId })
const validId = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 256
const validScope = (scope: ReplicaScope) => validId(scope.subjectId) && validId(scope.accountId) && validId(scope.boardId)
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
const assetPath = "/patchboard-private/api/assets"
const assetPattern = new RegExp("^"+assetPath+"\\?board_id=("+UUID+")&asset_id=("+UUID+")$")
const HASH = /^[0-9a-f]{64}$/
export const MAX_OFFLINE_ASSET_BYTES = 5 * 1024 * 1024
export const MAX_OFFLINE_RECORD_BYTES = 8 * 1024 * 1024
const encodedSize = (value:unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength
export const offlineRecordSize = (snapshot:JazzCanvasSnapshot,assets:readonly JazzOfflineAsset[]) => encodedSize({snapshot,assets})

/** Accept only the canonical relative asset path issued by Jazz for this board. */
export function offlineAssetIdFromUrl(boardId:string,url:unknown):string|null {
  if(typeof url!=="string")return null
  const match=assetPattern.exec(url)
  return match&&match[1]===boardId?match[2]:null
}

export function offlineImageUrls(payload:Record<string,unknown>):unknown[] {
  const properties=payload.properties as {imageUrl?:{image?:{url?:unknown}}}|undefined
  const urls:unknown[]=[]
  const direct=properties?.imageUrl?.image?.url
  if(direct!==undefined)urls.push(direct)
  const content=payload.content as {markdown?:unknown}|undefined
  if(typeof content?.markdown==="string"){
    for(const match of content.markdown.matchAll(/!\[[^\]\n]*\]\(([^)\n]+)\)/g)){
      const target=match[1].trim()
      // The native editor emits a relative Markdown destination, optionally
      // angle-bracketed. Ignore ordinary external images, not malformed Jazz URLs.
      urls.push(target.startsWith("<")?target.replace(/^<([^>]+)>.*$/,"$1"):target)
    }
  }
  return urls
}

/** Validate every same-origin Jazz asset reference before any downloads begin. */
export function referencedOfflineAssetIds(snapshot:JazzCanvasSnapshot):string[] {
  const found=new Set<string>()
  for(const entity of snapshot.entities){
    for(const url of offlineImageUrls(entity.payload)){
      const id=offlineAssetIdFromUrl(snapshot.board_id,url)
      if(id)found.add(id)
      else if(typeof url==="string"&&url.toLowerCase().includes(assetPath))throw new Error("Invalid or foreign-board image reference")
    }
  }
  return [...found].sort()
}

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
  if(encodedSize(snapshot)>MAX_OFFLINE_RECORD_BYTES)throw new Error("Offline snapshot exceeds the device limit")
}

function bytesToBase64(bytes:Uint8Array):string {
  let binary=""
  for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000))
  return btoa(binary)
}
function decodeAsset(asset:JazzOfflineAsset):Uint8Array<ArrayBuffer>|null {
  if(!asset||typeof asset.assetId!=="string"||!new RegExp("^"+UUID+"$").test(asset.assetId)||
     (asset.mime!=="image/png"&&asset.mime!=="image/jpeg")||typeof asset.sha256!=="string"||!HASH.test(asset.sha256)||
     !Number.isSafeInteger(asset.byteLength)||asset.byteLength<1||asset.byteLength>MAX_OFFLINE_ASSET_BYTES||
     typeof asset.base64!=="string"||asset.base64.length!==4*Math.ceil(asset.byteLength/3)||
     !/^[A-Za-z0-9+/]+={0,2}$/.test(asset.base64))return null
  try {
    const binary=atob(asset.base64),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0))
    if(bytes.length!==asset.byteLength||bytesToBase64(bytes)!==asset.base64)return null
    const png=asset.mime==="image/png"&&bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)
    const jpeg=asset.mime==="image/jpeg"&&bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255
    return png||jpeg?bytes:null
  }catch{return null}
}
async function digestHex(bytes:Uint8Array<ArrayBuffer>):Promise<string>{
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("")
}
async function expectedAssetId(boardId:string,sha256:string):Promise<string>{
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("dim0.canvas-asset.v1:"+boardId+":"+sha256)))
  digest[6]=(digest[6]&15)|80;digest[8]=(digest[8]&63)|128
  const h=Array.from(digest.slice(0,16),x=>x.toString(16).padStart(2,"0")).join("")
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-")
}
async function validateAsset(asset:JazzOfflineAsset,boardId:string):Promise<boolean>{
  const bytes=decodeAsset(asset)
  if(!bytes)return false
  const hash=await digestHex(bytes)
  return hash===asset.sha256&&await expectedAssetId(boardId,hash)===asset.assetId
}
export async function makeOfflineAsset(boardId:string,assetId:string,mime:JazzOfflineAsset["mime"],bytes:Uint8Array<ArrayBuffer>):Promise<JazzOfflineAsset>{
  const sha256=await digestHex(bytes)
  const asset={assetId,mime,base64:bytesToBase64(bytes),sha256,byteLength:bytes.length}
  if(!decodeAsset(asset)||await expectedAssetId(boardId,sha256)!==assetId)throw new Error("Invalid offline image asset")
  return asset
}
async function validateRecordAssets(record:JazzBoardReplicaRecord):Promise<boolean>{
  const assets=record.assets
  if(assets===undefined)return true // old text-only downloads remain readable
  if(!Array.isArray(assets)||offlineRecordSize(record.snapshot,assets)>MAX_OFFLINE_RECORD_BYTES)return false
  const refs=referencedOfflineAssetIds(record.snapshot)
  if(assets.length!==refs.length||assets.some((a,i)=>!a||a.assetId!==refs[i]))return false
  for(const asset of assets)if(!await validateAsset(asset,record.boardId))return false
  return true
}
/** Verify scope, snapshot and asset bytes before exposing or adopting a downloaded copy. */
export async function validatedOfflineReplica(record: JazzBoardReplicaRecord | undefined, scope: ReplicaScope): Promise<JazzBoardReplicaRecord | null> {
  if (!record || record.id !== key(scope) || record.subjectId !== scope.subjectId ||
      record.accountId !== scope.accountId || record.boardId !== scope.boardId ||
      !Number.isSafeInteger(record.downloadedAt) || record.downloadedAt < 0) return null
  try { validate(scope,record.title,record.snapshot);return await validateRecordAssets(record)?structuredClone(record):null }
  catch{return null}
}

/** Resolve only a referenced, validated sidecar from a verified scoped replica.
 * read/list check its digest before returning the record. No network fallback. */
export function offlineAssetDataUrl(record:JazzBoardReplicaRecord,scope:ReplicaScope,assetId:string):string|null {
  if(record.subjectId!==scope.subjectId||record.accountId!==scope.accountId||record.boardId!==scope.boardId||
     record.id!==key(scope))return null
  try{
    if(!referencedOfflineAssetIds(record.snapshot).includes(assetId))return null
    const asset=record.assets?.find(candidate=>candidate.assetId===assetId)
    return asset&&decodeAsset(asset)?"data:"+asset.mime+";base64,"+asset.base64:null
  }catch{return null}
}

export function offlineReplicaIsComplete(record:JazzBoardReplicaRecord):boolean {
  try{
    const refs=referencedOfflineAssetIds(record.snapshot),assets=record.assets
    return assets===undefined?refs.length===0:assets.length===refs.length&&assets.every((asset,index)=>asset.assetId===refs[index])
  }catch{return false}
}

/** Explicit, device-local read replica; one atomic snapshot+assets record. */
export class JazzOfflineReplica {
  private readonly engine: StorageEngine
  constructor(engine: StorageEngine) { this.engine=engine }
  async save(scope: ReplicaScope,title: string,snapshot: JazzCanvasSnapshot,assets:JazzOfflineAsset[]=[],beforeCommit?:()=>void): Promise<void> {
    const record:JazzBoardReplicaRecord={...scope,id:key(scope),title,downloadedAt:Date.now(),snapshot:structuredClone(snapshot),assets:structuredClone(assets)}
    validate(scope,title,record.snapshot)
    if(offlineRecordSize(record.snapshot,record.assets!)>MAX_OFFLINE_RECORD_BYTES)throw new Error("Offline snapshot exceeds the device limit")
    if(!await validateRecordAssets(record))throw new Error("Offline image assets do not match snapshot references")
    beforeCommit?.()
    await this.engine.put(store,record)
  }
  async read(scope: ReplicaScope): Promise<JazzBoardReplicaRecord | null> {
    if (!validScope(scope)) return null
    return validatedOfflineReplica(await this.engine.get<JazzBoardReplicaRecord>(store,key(scope)),scope)
  }
  async list(identity: ReplicaIdentity): Promise<JazzBoardReplicaRecord[]> {
    if (!validId(identity.accountId) || !validId(identity.subjectId)) return []
    const rows=await this.engine.list<JazzBoardReplicaRecord>(store,{index:"by-account",range:eq(identity.accountId)})
    const valid=await Promise.all(rows.map(row=>validatedOfflineReplica(row,{...identity,boardId:row.boardId})))
    return valid.filter((row):row is JazzBoardReplicaRecord=>!!row).sort((a,b)=>a.boardId.localeCompare(b.boardId))
  }
  async remove(scope: ReplicaScope): Promise<void> { if (validScope(scope)) await this.engine.delete(store,key(scope)) }
  async clearIdentity(identity: ReplicaIdentity): Promise<void> {
    if (!validId(identity.accountId) || !validId(identity.subjectId)) return
    await this.engine.tx([store],async tx=>{
      const rows=await tx.list<JazzBoardReplicaRecord>(store,{index:"by-account",range:eq(identity.accountId)})
      for(const row of rows)if(row.subjectId===identity.subjectId&&row.accountId===identity.accountId&&
        row.id===key({...identity,boardId:row.boardId}))await tx.delete(store,row.id)
    })
  }
}
