import { getLocalStores } from "@/features/local-stores"
import type { JazzBoardReplicaRecord, JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError, loadJazzCanvas, type JazzCanvasRecord, type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica, offlineReplicaAccessLostEvent, type ReplicaScope } from "./jazz-offline-replica"
import { JazzNoteOutbox, isSheetBodyDraft,validSheetBodyDraft,validJazzTitleBodyPatch,isReviewedDraft,canAppendTitleDrafts,canAppendTitleAfterPosition,canAppendBodyAfterPosition,canAppendBodyAfterSize,canAppendTitleAfterSize,canAppendPositionDraft,canAppendSizeDraft,canAppendFolderGeometry,isBoundGeometryDraft,isFolderGeometryDraft,titleDraftPredecessors,type TitleDraftPredecessors,strictTextDraft } from "./jazz-note-outbox"
import { eligibleOfflineSheetMarkdown,offlineSheetAncestry,sameOfflineSheetAncestry,validOfflineSheetBody } from "./jazz-offline-sheet-page"
import { submitJazzNoteOutboxEntry } from "./jazz-note-outbox-replay"

// This increment deliberately excludes applets, documents, image-bearing notes,
// nested sheet pages, executable artifacts, and unsupported geometry/metadata edits.
const markdownTypes = new Set(["rectangle","ellipse","diamond","sheet","text","layered-rectangle","thought-cloud","capsule","layered-diamond","soft-diamond","layered-circle","tag"])
const assetRef = /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i
const bound = (scope:ReplicaScope) => sameOfflineIdentity(scope,readOfflineIdentity())
const scopeKey = (scope:ReplicaScope) => JSON.stringify([scope.subjectId,scope.accountId,scope.boardId])
const validScope = (record:JazzBoardReplicaRecord,scope:ReplicaScope) => record.id===scopeKey(scope)&&
  record.subjectId===scope.subjectId&&record.accountId===scope.accountId&&record.boardId===scope.boardId&&record.snapshot.board_id===scope.boardId
const editableRole = (role:unknown) => role==="owner"||role==="member"
const empty = () => ({entries:[] as JazzNoteOutboxRecord[],synced:false})
const running = new Map<string,Promise<{entries:JazzNoteOutboxRecord[];synced:boolean}>>()

async function verifiedOnline(scope:ReplicaScope):Promise<boolean>{
  if(!navigator.onLine||!bound(scope))return false
  try{
    const identity=await currentJazzIdentity()
    return navigator.onLine&&!!identity&&identity.id===scope.subjectId&&identity.accountId===scope.accountId&&bound(scope)
  }catch{return false}
}

export function eligibleOfflineMarkdown(row:JazzCanvasRecord):boolean {
  const p=row.payload,style=p.style,content=p.content
  return row.kind==="node"&&p.type==="note"&&!Object.hasOwn(p,"sheetParentId")&&
    Number.isSafeInteger(row.version)&&row.version>0&&row.version<Number.MAX_SAFE_INTEGER&&
    !!style&&typeof style==="object"&&!Array.isArray(style)&&markdownTypes.has(String((style as Record<string,unknown>).type))&&
    !assetRef.test(JSON.stringify(p))&&
    (content===undefined||!!content&&typeof content==="object"&&!Array.isArray(content)&&
      (typeof (content as Record<string,unknown>).markdown==="string"||Object.keys(content).length===0))
}

/** Read only a valid existing structured label; the server patch preserves its other fields. */
export function readOfflineNoteTitle(payload:Record<string,unknown>):string|null {
  const label=payload.label
  if(!label||typeof label!=="object"||Array.isArray(label))return null
  const markdown=(label as {markdown?:unknown}).markdown
  return typeof markdown==="string"?markdown:null
}
export function validOfflineTitle(title:string):boolean {
  return typeof title==="string"&&!!title.trim()&&title.length<=2000&&!assetRef.test(title)
}
export function eligibleOfflineTitle(row:JazzCanvasRecord):boolean {
  const style=row.payload.style as {groupIds?:unknown}|undefined
  const title=readOfflineNoteTitle(row.payload)
  return eligibleOfflineMarkdown(row)&&title!==null&&title.length<=2000&&
    (style?.groupIds===undefined||Array.isArray(style.groupIds)&&style.groupIds.length===0)
}

/** Save a title-only draft; an explicit exact predecessor sequence permits another
 * title-bearing edit without changing previous requests. */
export async function saveOfflineTitle(record:JazzBoardReplicaRecord,scope:ReplicaScope,entityId:string,title:string,appendAfter?:TitleDraftPredecessors):Promise<JazzNoteOutboxRecord>{
  const check=()=>{if(navigator.onLine||!bound(scope))throw new Error("Offline identity or network state changed")}
  check()
  if(!validScope(record,scope)||record.snapshot.public_read===true||!editableRole(record.snapshot.role)||!validOfflineTitle(title))
    throw new Error("Offline title draft is not eligible")
  const {engine}=await getLocalStores();check()
  const saved=await new JazzOfflineReplica(engine).read(scope);check()
  if(!saved||saved.snapshot.public_read===true||!editableRole(saved.snapshot.role)||saved.downloadedAt!==record.downloadedAt)
    throw new Error("Offline copy changed; reopen the note")
  const entity=saved.snapshot.entities.find(candidate=>candidate.id===entityId),displayed=record.snapshot.entities.find(candidate=>candidate.id===entityId)
  const predecessors=titleDraftPredecessors(appendAfter)
  const parent=entity&&offlineGeometryParent(entity,saved.snapshot),displayParent=displayed&&offlineGeometryParent(displayed,record.snapshot)
  const folderTitle=appendAfter!==undefined&&typeof parent==="string"&&(predecessors.length===0||predecessors.some(isFolderGeometryDraft))
  if(folderTitle){
    if(!entity||!displayed||entity.version!==displayed.version||parent!==displayParent||
      !eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||
      !eligibleOfflinePosition(entity,saved.snapshot)||!eligibleOfflinePosition(displayed,record.snapshot)||
      readOfflineNoteTitle(entity.payload)!==readOfflineNoteTitle(displayed.payload)||
      JSON.stringify(readOfflineNotePosition(entity.payload))!==JSON.stringify(readOfflineNotePosition(displayed.payload))||
      predecessors.some(row=>"size" in row.patch)&&
      (!eligibleOfflineSize(entity,saved.snapshot)||!eligibleOfflineSize(displayed,record.snapshot)||
        JSON.stringify(readOfflineNoteSize(entity.payload))!==JSON.stringify(readOfflineNoteSize(displayed.payload)))||
      predecessors.length>0&&!canAppendFolderGeometry(scope,entityId,entity.version,parent,predecessors,"title")||
      title===offlineSavedText(entity,predecessors).title)
      throw new Error("Offline folder title draft is not eligible")
    return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,subjectId:scope.subjectId,boardId:scope.boardId,entityId,
      baseVersion:entity.version,requestId:crypto.randomUUID(),patch:{label_markdown:title},geometryParentId:parent,requireEmpty:true,appendAfter,beforeCommit:check})
  }
  if(!entity||!displayed||entity.version!==displayed.version||!eligibleOfflineTitle(entity)||
      readOfflineNoteTitle(entity.payload)!==readOfflineNoteTitle(displayed.payload)||
      titleDraftPredecessors(appendAfter).length===2&&titleDraftPredecessors(appendAfter).some(row=>"position" in row.patch||"size" in row.patch)&&
      (!eligibleOfflinePosition(entity)||!eligibleOfflinePosition(displayed)||!eligibleOfflineSize(entity)||!eligibleOfflineSize(displayed))||
      appendAfter!==undefined&&!canAppendTitleDrafts(scope,entityId,entity.version,titleDraftPredecessors(appendAfter))&&
      !((eligibleOfflinePosition(entity)&&eligibleOfflinePosition(displayed)&&canAppendTitleAfterPosition(scope,entityId,entity.version,titleDraftPredecessors(appendAfter))||
        eligibleOfflineSize(entity)&&eligibleOfflineSize(displayed)&&canAppendTitleAfterSize(scope,entityId,entity.version,titleDraftPredecessors(appendAfter))))||
      title===offlineSavedText(entity,titleDraftPredecessors(appendAfter)).title)
    throw new Error("Offline title draft is not eligible")
  return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,subjectId:scope.subjectId,boardId:scope.boardId,entityId,
    baseVersion:entity.version,requestId:crypto.randomUUID(),patch:{label_markdown:title},requireEmpty:true,appendAfter,beforeCommit:check})
}

export function readOfflineNoteBody(payload:Record<string,unknown>):string {
  const content=payload.content as {markdown?:unknown}|undefined
  return typeof content?.markdown==="string"?content.markdown:""
}
export function validOfflineTitleBody(title:string,body:string):boolean {
  return validJazzTitleBodyPatch({label_markdown:title,content_markdown:body})
}
/** Compute editor values by applying ordered saved text patches only to
 * a display copy. Never alter the downloaded canonical replica. */
export function offlineSavedText(entity:JazzCanvasRecord,entries:readonly JazzNoteOutboxRecord[]):{title:string|null;body:string}{
  let title=readOfflineNoteTitle(entity.payload),body=readOfflineNoteBody(entity.payload)
  for(const entry of [...entries].filter(row=>row.entityId===entity.id).sort((a,b)=>a.expectedVersion-b.expectedVersion)){
    if("label_markdown" in entry.patch)title=entry.patch.label_markdown
    if("content_markdown" in entry.patch)body=entry.patch.content_markdown
  }
  return {title,body}
}
/** One immutable title/body request, optionally following the exact saved sequence. */
export async function saveOfflineTitleBody(record:JazzBoardReplicaRecord,scope:ReplicaScope,entityId:string,title:string,body:string,appendAfter?:TitleDraftPredecessors):Promise<JazzNoteOutboxRecord>{
  const check=()=>{if(navigator.onLine||!bound(scope))throw new Error("Offline identity or network state changed")}
  check()
  if(!validScope(record,scope)||record.snapshot.public_read===true||!editableRole(record.snapshot.role)||!validOfflineTitleBody(title,body))
    throw new Error("Offline title and body draft is not eligible")
  const {engine}=await getLocalStores();check()
  const saved=await new JazzOfflineReplica(engine).read(scope);check()
  if(!saved||saved.snapshot.public_read===true||!editableRole(saved.snapshot.role)||saved.downloadedAt!==record.downloadedAt)
    throw new Error("Offline copy changed; reopen the note")
  const entity=saved.snapshot.entities.find(candidate=>candidate.id===entityId),displayed=record.snapshot.entities.find(candidate=>candidate.id===entityId)
  const predecessors=titleDraftPredecessors(appendAfter)
  const parent=entity&&offlineGeometryParent(entity,saved.snapshot),displayParent=displayed&&offlineGeometryParent(displayed,record.snapshot)
  const folderPair=appendAfter!==undefined&&typeof parent==="string"&&(predecessors.length===0||predecessors.some(isFolderGeometryDraft))
  if(folderPair){
    if(!entity||!displayed||entity.version!==displayed.version||parent!==displayParent||
      !eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||
      !eligibleOfflinePosition(entity,saved.snapshot)||!eligibleOfflinePosition(displayed,record.snapshot)||
      readOfflineNoteTitle(entity.payload)!==readOfflineNoteTitle(displayed.payload)||
      readOfflineNoteBody(entity.payload)!==readOfflineNoteBody(displayed.payload)||
      JSON.stringify(readOfflineNotePosition(entity.payload))!==JSON.stringify(readOfflineNotePosition(displayed.payload))||
      predecessors.some(row=>"size" in row.patch)&&
      (!eligibleOfflineSize(entity,saved.snapshot)||!eligibleOfflineSize(displayed,record.snapshot)||
        JSON.stringify(readOfflineNoteSize(entity.payload))!==JSON.stringify(readOfflineNoteSize(displayed.payload)))||
      predecessors.length>0&&!canAppendFolderGeometry(scope,entityId,entity.version,parent,predecessors,"title-body"))
      throw new Error("Offline folder title and body draft is not eligible")
    const effective=offlineSavedText(entity,predecessors)
    if(title===effective.title&&body===effective.body)throw new Error("Offline folder title and body draft is not eligible")
    return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,subjectId:scope.subjectId,boardId:scope.boardId,entityId,
      baseVersion:entity.version,requestId:crypto.randomUUID(),patch:{label_markdown:title,content_markdown:body},geometryParentId:parent,requireEmpty:true,appendAfter,beforeCommit:check})
  }
  if(!entity||!displayed||entity.version!==displayed.version||!eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||
      readOfflineNoteTitle(entity.payload)!==readOfflineNoteTitle(displayed.payload)||
      readOfflineNoteBody(entity.payload)!==readOfflineNoteBody(displayed.payload)||
      titleDraftPredecessors(appendAfter).length===2&&titleDraftPredecessors(appendAfter).some(row=>"position" in row.patch||"size" in row.patch)&&
      (!eligibleOfflinePosition(entity)||!eligibleOfflinePosition(displayed)||!eligibleOfflineSize(entity)||!eligibleOfflineSize(displayed))||
      appendAfter!==undefined&&!canAppendTitleDrafts(scope,entityId,entity.version,titleDraftPredecessors(appendAfter))&&
      !((eligibleOfflinePosition(entity)&&eligibleOfflinePosition(displayed)&&canAppendTitleAfterPosition(scope,entityId,entity.version,titleDraftPredecessors(appendAfter))||
        eligibleOfflineSize(entity)&&eligibleOfflineSize(displayed)&&canAppendTitleAfterSize(scope,entityId,entity.version,titleDraftPredecessors(appendAfter)))))
    throw new Error("Offline title and body draft is not eligible")
  const effective=offlineSavedText(entity,titleDraftPredecessors(appendAfter))
  if(title===effective.title&&body===effective.body)throw new Error("Offline title and body draft is not eligible")
  return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,subjectId:scope.subjectId,boardId:scope.boardId,entityId,
    baseVersion:entity.version,requestId:crypto.randomUUID(),patch:{label_markdown:title,content_markdown:body},requireEmpty:true,appendAfter,beforeCommit:check})
}

/** Positions are stored in the canonical note property envelope, not at payload.position. */
export function readOfflineNotePosition(payload:Record<string,unknown>):{x:number;y:number}|null {
  const properties=payload.properties as {nodePosition?:{type?:unknown;position?:{x?:unknown;y?:unknown}}}|undefined
  const p=properties?.nodePosition
  const x=p?.position?.x,y=p?.position?.y
  return p?.type==="position"&&typeof x==="number"&&typeof y==="number"&&Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null
}
/** Return the actual folder coordinate space, null for the existing root
 * contract, or undefined for missing/ambiguous/invalid folder ancestry.
 * Root-only callers retain their established behavior. */
export function offlineGeometryParent(row:JazzCanvasRecord,snapshot?:JazzCanvasSnapshot):string|null|undefined {
  const parent=row.payload.parentId??null
  if(parent===null)return null
  if(!snapshot||typeof parent!=="string"||!parent||parent.length>256||snapshot.board_id!==row.boardId)return undefined
  const exact=(candidate:JazzCanvasRecord)=>candidate.boardId===snapshot.board_id&&candidate.kind==="node"&&
    candidate.payload.id===candidate.id&&candidate.payload.graphUid===snapshot.board_id&&
    Number.isSafeInteger(candidate.version)&&candidate.version>0&&candidate.payload.version===candidate.version&&
    candidate.payload.type==="note"&&!Object.hasOwn(candidate.payload,"sheetParentId")
  const matches=snapshot.entities.filter(candidate=>candidate.id===row.id)
  if(matches.length!==1||!exact(row)||matches[0].version!==row.version||matches[0].payload.parentId!==parent)return undefined
  const visited=new Set([row.id])
  let cursor:unknown=parent
  while(cursor!==null){
    if(typeof cursor!=="string"||!cursor||visited.has(cursor))return undefined
    visited.add(cursor)
    const parents=snapshot.entities.filter(candidate=>candidate.id===cursor)
    if(parents.length!==1||!exact(parents[0])||(parents[0].payload.style as {type?:unknown}|undefined)?.type!=="folder")return undefined
    cursor=parents[0].payload.parentId??null
  }
  return parent
}
export function eligibleOfflinePosition(row:JazzCanvasRecord,snapshot?:JazzCanvasSnapshot):boolean {
  const p=row.payload,style=p.style as {groupIds?:unknown}|undefined
  const properties=p.properties as {pinned?:{boolean?:unknown}}|undefined
  return eligibleOfflineMarkdown(row)&&offlineGeometryParent(row,snapshot)!==undefined&&
    (style?.groupIds===undefined||Array.isArray(style.groupIds)&&style.groupIds.length===0)&&
    properties?.pinned?.boolean!==true&&!!readOfflineNotePosition(p)
}

/** Read the canonical persisted size envelope when dimensions are valid. */
export function readOfflineNoteSize(payload:Record<string,unknown>):{width:number;height:number}|null {
  const properties=payload.properties as {nodeSize?:{type?:unknown;size?:{width?:unknown;height?:unknown}}}|undefined
  const p=properties?.nodeSize,width=p?.size?.width,height=p?.size?.height
  return p?.type==="size"&&typeof width==="number"&&typeof height==="number"&&Number.isFinite(width)&&Number.isFinite(height)?{width,height}:null
}
export function eligibleOfflineSize(row:JazzCanvasRecord,snapshot?:JazzCanvasSnapshot):boolean {
  if(!eligibleOfflinePosition(row,snapshot))return false
  const size=readOfflineNoteSize(row.payload)
  if(!size)return false
  const min=(value:unknown)=>value===undefined?1:typeof value==="number"&&Number.isFinite(value)&&value>=1?value:null
  const widthMin=min(row.payload.minWidth),heightMin=min(row.payload.minHeight)
  return widthMin!==null&&heightMin!==null&&size.width>=widthMin&&size.height>=heightMin&&size.width<=10000&&size.height<=10000
}
/** Save a standalone legacy size or one explicitly bound resize against the
 * downloaded revision and the exact displayed predecessor sequence. */
export async function saveOfflineSize(record:JazzBoardReplicaRecord,scope:ReplicaScope,entityId:string,size:{width:number;height:number},appendAfter?:TitleDraftPredecessors):Promise<JazzNoteOutboxRecord>{
  const check=()=>{if(navigator.onLine||!bound(scope))throw new Error("Offline identity or network state changed")}
  check()
  if(!validScope(record,scope)||record.snapshot.public_read===true||!editableRole(record.snapshot.role)||!Number.isFinite(size.width)||!Number.isFinite(size.height)||size.width<1||size.height<1||size.width>10000||size.height>10000)throw new Error("Offline size draft is not eligible")
  const {engine}=await getLocalStores();check()
  const saved=await new JazzOfflineReplica(engine).read(scope);check()
  if(!saved||saved.snapshot.public_read===true||!editableRole(saved.snapshot.role)||saved.downloadedAt!==record.downloadedAt)throw new Error("Offline copy changed; reopen the note")
  const entity=saved.snapshot.entities.find(candidate=>candidate.id===entityId),displayed=record.snapshot.entities.find(candidate=>candidate.id===entityId)
  const old=entity&&readOfflineNoteSize(entity.payload),shown=displayed&&readOfflineNoteSize(displayed.payload)
  const predecessors=titleDraftPredecessors(appendAfter)
  const parent=entity&&offlineGeometryParent(entity,saved.snapshot),displayParent=displayed&&offlineGeometryParent(displayed,record.snapshot)
  if(!entity||!displayed||entity.version!==displayed.version||!eligibleOfflineSize(entity,saved.snapshot)||!eligibleOfflineSize(displayed,record.snapshot)||!old||!shown||
    parent===undefined||parent!==displayParent||
    parent!==null&&predecessors.length>0&&!canAppendFolderGeometry(scope,entityId,entity.version,parent,predecessors,"size")||
    old.width!==shown.width||old.height!==shown.height||
    parent!==null&&predecessors.some(row=>"label_markdown" in row.patch)&&
      (!eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||!eligibleOfflinePosition(entity,saved.snapshot)||
        !eligibleOfflinePosition(displayed,record.snapshot)||readOfflineNoteTitle(entity.payload)!==readOfflineNoteTitle(displayed.payload))||
    parent!==null&&predecessors.some(row=>"content_markdown" in row.patch)&&
      (!eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||readOfflineNoteBody(entity.payload)!==readOfflineNoteBody(displayed.payload))||
    predecessors.some(row=>"position" in row.patch)&&(!eligibleOfflinePosition(entity,saved.snapshot)||!eligibleOfflinePosition(displayed,record.snapshot)||
      parent!==null&&JSON.stringify(readOfflineNotePosition(entity.payload))!==JSON.stringify(readOfflineNotePosition(displayed.payload)))||
    size.width<Math.max(1,Number(entity.payload.minWidth??1))||size.height<Math.max(1,Number(entity.payload.minHeight??1))||
    old.width===size.width&&old.height===size.height||
    parent===null&&appendAfter!==undefined&&predecessors.length>0&&(!eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||
      !canAppendSizeDraft(scope,entityId,entity.version,predecessors)))throw new Error("Offline size draft is not eligible")
  return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,subjectId:parent!==null||appendAfter!==undefined?scope.subjectId:undefined,boardId:scope.boardId,entityId,baseVersion:entity.version,
    requestId:crypto.randomUUID(),patch:{size:{width:size.width,height:size.height}},requireEmpty:true,appendAfter,...(parent===null?{}:{geometryParentId:parent}),beforeCommit:check})
}

export async function listOfflineMarkdown(scope:ReplicaScope):Promise<JazzNoteOutboxRecord[]> {
  if(!bound(scope))return []
  const {engine}=await getLocalStores()
  if(!bound(scope))return []
  const entries=await new JazzNoteOutbox(engine).list(scope)
  return bound(scope)?entries:[]
}

export async function saveOfflineMarkdown(record:JazzBoardReplicaRecord,scope:ReplicaScope,entityId:string,markdown:string,appendAfter?:TitleDraftPredecessors):Promise<JazzNoteOutboxRecord>{
  // No network access at save time. The saved role is a historical permission
  // hint, not an online authorization. Jazz checks the actual role at replay.
  const check=()=>{
    if(navigator.onLine||!bound(scope))throw new Error("Offline identity or network state changed")
  }
  check()
  if(!validScope(record,scope)||!editableRole(record.snapshot.role)||typeof markdown!=="string"||
    markdown.length>16000||assetRef.test(markdown))throw new Error("Offline Markdown draft is not eligible")
  const {engine}=await getLocalStores()
  check()
  const saved=await new JazzOfflineReplica(engine).read(scope)
  check()
  if(!saved||!editableRole(saved.snapshot.role)||saved.downloadedAt!==record.downloadedAt)
    throw new Error("Offline copy changed; reopen the note")
  const entity=saved.snapshot.entities.find(candidate=>candidate.id===entityId)
  const displayed=record.snapshot.entities.find(candidate=>candidate.id===entityId)
  // Sheet pages use one standalone body draft, not the folder/geometry protocol.
  if(entity&&Object.hasOwn(entity.payload,"sheetParentId")){
    const path=offlineSheetAncestry(entity,saved.snapshot),parent=path?.[0]?.id
    if(!parent||!displayed||appendAfter!==undefined||saved.snapshot.public_read===true||record.snapshot.public_read===true||
      !eligibleOfflineSheetMarkdown(entity,saved.snapshot)||!eligibleOfflineSheetMarkdown(displayed,record.snapshot)||
      !sameOfflineSheetAncestry(offlineSheetAncestry(displayed,record.snapshot),path)||JSON.stringify(entity)!==JSON.stringify(displayed)||
      !validOfflineSheetBody(markdown)||markdown===readOfflineNoteBody(entity.payload))
      throw new Error("Offline Sheet draft is not eligible")
    return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,subjectId:scope.subjectId,boardId:scope.boardId,entityId,
      baseVersion:entity.version,requestId:crypto.randomUUID(),patch:{content_markdown:markdown},requireEmpty:true,
      sheetCapture:{parentId:parent,...(path?.length===2?{ancestry:path}:{}),record:saved},beforeCommit:check})
  }
  const predecessors=titleDraftPredecessors(appendAfter)
  const parent=entity&&offlineGeometryParent(entity,saved.snapshot),displayParent=displayed&&offlineGeometryParent(displayed,record.snapshot)
  const folderBody=appendAfter!==undefined&&typeof parent==="string"
  if(!entity||!displayed||entity.version!==displayed.version||!eligibleOfflineMarkdown(entity)||
    appendAfter!==undefined&&(saved.snapshot.public_read===true||record.snapshot.public_read===true||
      !eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||parent===undefined||parent!==displayParent||
      !eligibleOfflinePosition(entity,saved.snapshot)||!eligibleOfflinePosition(displayed,record.snapshot)||
      readOfflineNoteBody(entity.payload)!==readOfflineNoteBody(displayed.payload)||
      predecessors.some(row=>"size" in row.patch)&&(!eligibleOfflineSize(entity,saved.snapshot)||!eligibleOfflineSize(displayed,record.snapshot)||
        folderBody&&JSON.stringify(readOfflineNoteSize(entity.payload))!==JSON.stringify(readOfflineNoteSize(displayed.payload)))||
      predecessors.length>0&&!(folderBody?canAppendFolderGeometry(scope,entityId,entity.version,parent,predecessors,"body"):
        canAppendBodyAfterPosition(scope,entityId,entity.version,predecessors)||
        eligibleOfflineSize(entity)&&eligibleOfflineSize(displayed)&&canAppendBodyAfterSize(scope,entityId,entity.version,predecessors)))||
    markdown===readOfflineNoteBody(entity.payload))
    throw new Error("Offline Markdown draft is not eligible")
  return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,subjectId:appendAfter===undefined?undefined:scope.subjectId,boardId:scope.boardId,entityId,
    baseVersion:entity.version,requestId:crypto.randomUUID(),patch:{content_markdown:markdown},requireEmpty:true,appendAfter,...(folderBody?{geometryParentId:parent}:{}),beforeCommit:check})
}

/** Save one eligible ordinary note position against the downloaded revision. */
export async function saveOfflinePosition(record:JazzBoardReplicaRecord,scope:ReplicaScope,entityId:string,position:{x:number;y:number},appendAfter?:TitleDraftPredecessors):Promise<JazzNoteOutboxRecord>{
  const check=()=>{if(navigator.onLine||!bound(scope))throw new Error("Offline identity or network state changed")}
  check()
  if(!validScope(record,scope)||record.snapshot.public_read===true||!editableRole(record.snapshot.role)||!Number.isFinite(position.x)||!Number.isFinite(position.y)||
    Math.abs(position.x)>1e6||Math.abs(position.y)>1e6)throw new Error("Offline position draft is not eligible")
  const {engine}=await getLocalStores();check()
  const saved=await new JazzOfflineReplica(engine).read(scope);check()
  if(!saved||!editableRole(saved.snapshot.role)||saved.downloadedAt!==record.downloadedAt)throw new Error("Offline copy changed; reopen the note")
  const entity=saved.snapshot.entities.find(candidate=>candidate.id===entityId),displayed=record.snapshot.entities.find(candidate=>candidate.id===entityId)
  if(!bound(scope)||navigator.onLine)throw new Error("Offline identity or network state changed")
  const old=entity&&readOfflineNotePosition(entity.payload),shown=displayed&&readOfflineNotePosition(displayed.payload)
  const predecessors=titleDraftPredecessors(appendAfter)
  const parent=entity&&offlineGeometryParent(entity,saved.snapshot),displayParent=displayed&&offlineGeometryParent(displayed,record.snapshot)
  if(!entity||!displayed||saved.snapshot.public_read===true||entity.version!==displayed.version||!eligibleOfflinePosition(entity,saved.snapshot)||!eligibleOfflinePosition(displayed,record.snapshot)||!old||!shown||
    parent===undefined||parent!==displayParent||
    parent!==null&&predecessors.length>0&&!canAppendFolderGeometry(scope,entityId,entity.version,parent,predecessors,"position")||
    old.x!==shown.x||old.y!==shown.y||old.x===position.x&&old.y===position.y||
    parent!==null&&predecessors.some(row=>"label_markdown" in row.patch)&&
      (!eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||readOfflineNoteTitle(entity.payload)!==readOfflineNoteTitle(displayed.payload))||
    parent!==null&&predecessors.some(row=>"content_markdown" in row.patch)&&
      (!eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||readOfflineNoteBody(entity.payload)!==readOfflineNoteBody(displayed.payload))||
    predecessors.some(row=>"size" in row.patch)&&(!eligibleOfflineSize(entity,saved.snapshot)||!eligibleOfflineSize(displayed,record.snapshot)||
      parent!==null&&JSON.stringify(readOfflineNoteSize(entity.payload))!==JSON.stringify(readOfflineNoteSize(displayed.payload)))||
    parent===null&&appendAfter!==undefined&&predecessors.length>0&&(!eligibleOfflineTitle(entity)||!eligibleOfflineTitle(displayed)||
      !canAppendPositionDraft(scope,entityId,entity.version,predecessors)))
    throw new Error("Offline position draft is not eligible")
  return new JazzNoteOutbox(engine).enqueue({accountId:scope.accountId,subjectId:parent!==null||appendAfter!==undefined?scope.subjectId:undefined,boardId:scope.boardId,entityId,baseVersion:entity.version,
    requestId:crypto.randomUUID(),patch:{position:{x:position.x,y:position.y}},requireEmpty:true,appendAfter,...(parent===null?{}:{geometryParentId:parent}),beforeCommit:check})
}

export async function replayOfflineMarkdown(scope:ReplicaScope):Promise<{entries:JazzNoteOutboxRecord[];synced:boolean}>{
  if(!navigator.onLine||!bound(scope))return empty()
  const key=scopeKey(scope),existing=running.get(key)
  if(existing)return existing
  const run=()=>replay(scope)
  const task=(navigator.locks?navigator.locks.request("dim0-offline-markdown:"+key,{mode:"exclusive"},run):run()).finally(()=>running.delete(key))
  running.set(key,task)
  return task
}

async function replay(scope:ReplicaScope):Promise<{entries:JazzNoteOutboxRecord[];synced:boolean}>{
  if(!await verifiedOnline(scope))return empty()
  const {engine}=await getLocalStores(),outbox=new JazzNoteOutbox(engine)
  if(!bound(scope)||!navigator.onLine)return empty()
  const entries=await outbox.list(scope)
  const result=async(synced=false)=>({entries:await listOfflineMarkdown(scope),synced:bound(scope)&&synced})
  const pending=entries.filter(entry=>entry.state==="pending")
  if(!pending.length)return result()
  // Only immutable subject-bound protocol entries can be automatically
  // retried after re-invitation. Legacy unbound single saves retain their
  // existing conflict behavior. Each actual dispatch still validates the
  // exact sequence, identity, live role and receipt.
  const recoverableAfterAccessLoss=(entry:JazzNoteOutboxRecord)=>
    entry.subjectId===scope.subjectId&&
    (isSheetBodyDraft(entry)?validSheetBodyDraft(entry):isFolderGeometryDraft(entry)||strictTextDraft(entry)||isBoundGeometryDraft(entry)||isReviewedDraft(entry))
  let board
  const deny=async(accessLost=false,synced=false)=>{
    if(!await verifiedOnline(scope))return empty()
    if(accessLost){
      // A confirmed board-level denial invalidates the historical replica,
      // but does not decide the outcome of an immutable subject-bound request.
      // Keep that sequence retryable if the same account is invited again.
      const replica=new JazzOfflineReplica(engine)
      const cached=await replica.read(scope)
      if(!await verifiedOnline(scope))return empty()
      await replica.remove(scope)
      if(cached&&bound(scope))window.dispatchEvent(new CustomEvent(offlineReplicaAccessLostEvent,{detail:scope}))
    }
    for(const entry of await outbox.list(scope)){
      if(!bound(scope)||!navigator.onLine)return empty()
      if(entry.state==="pending"&&!((accessLost||isSheetBodyDraft(entry))&&recoverableAfterAccessLoss(entry)))await outbox.markConflict(entry)
    }
    return result(synced)
  }
  try{board=await (pending.some(row=>isReviewedDraft(row)||strictTextDraft(row)||isBoundGeometryDraft(row))?loadJazzCanvas(scope.boardId,scope.accountId):loadJazzCanvas(scope.boardId))}
  catch(error){
    if(error instanceof JazzCanvasApiError&&[403,404].includes(error.status))return deny(true)
    return result()
  }
  if(!await verifiedOnline(scope)||board.board_id!==scope.boardId)return empty()
  if(board.public_read===true)return deny(true)
  if(board.role==="viewer")return deny()
  if(!editableRole(board.role))return result()
  const blocked=new Set<string>()
  let synced=false
  for(const entry of entries){
      if(entry.state==="conflict"){blocked.add(entry.entityId);continue}
    if(blocked.has(entry.entityId))continue
    if(!await verifiedOnline(scope))break
    // Avoid replaying an entry already settled in another tab. Never change its
    // expectedVersion merely because the live snapshot is newer: the receipt
    // might already have committed and been lost.
    const liveEntries=await outbox.list(scope)
    const head=liveEntries.find(candidate=>candidate.entityId===entry.entityId)
    if(!head)continue
    if(head.id!==entry.id||head.state!=="pending"||!await outbox.isPendingHead(entry)){blocked.add(entry.entityId);continue}
    if(!bound(scope)||!navigator.onLine)break
    try{
      const submitted=await submitJazzNoteOutboxEntry(entry)
      if(!bound(scope))break
      if(submitted.kind==="markdown"){
        const receipt=submitted.record
        if(receipt.boardId!==scope.boardId||receipt.kind!=="node"||! ("content_markdown" in entry.patch)||
          (receipt.payload.content as {markdown?:unknown}|undefined)?.markdown!==entry.patch.content_markdown)throw new Error("Jazz receipt body or scope mismatch")
        await outbox.acknowledge(entry,receipt)
      }else if(submitted.kind==="strict-text"){
        // submitJazzNoteOutboxEntry verified exact subject/account, the
        // immutable title-bearing receipt (both values for a pair), and the post-response identity.
        await outbox.acknowledge(entry,submitted.record)
      }else{
        await outbox.acknowledge(entry,{...submitted.receipt.entities[0],receiptId:submitted.receipt.receiptId,replayed:submitted.receipt.replayed})
      }
      synced=true
    }catch(error){
      if(!bound(scope))break
      if(error instanceof JazzCanvasApiError&&[403,404,409].includes(error.status)){
        if(!await verifiedOnline(scope))break
        if(error.status!==409&&pending.some(recoverableAfterAccessLoss)){
          // Access can disappear between the board check and a later
          // operation. Distinguish loss of the board from entity-level
          // refusal; an unavailable recheck must not dispatch the suffix.
          let current:JazzCanvasSnapshot
          try{current=await loadJazzCanvas(scope.boardId,scope.accountId)}
          catch(accessError){
            if(accessError instanceof JazzCanvasApiError&&[403,404].includes(accessError.status))return deny(true,synced)
            break
          }
          if(!await verifiedOnline(scope)||current.board_id!==scope.boardId)break
          if(current.public_read===true)return deny(true,synced)
          if(current.role==="viewer")return deny(false,synced)
          if(!editableRole(current.role))break
        }
        await outbox.markConflict(entry,error.status===409&&(!isSheetBodyDraft(entry)||error.code==="Canvas version conflict"));blocked.add(entry.entityId);continue
      }
      // A transport/identity error or unknown outcome retains the exact request.
      break
    }
  }
  return result(synced)
}
