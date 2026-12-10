import type { JazzCanvasRecord,JazzCanvasSnapshot } from "./jazz-canvas-api"

const assetRef=/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i
const pageDirective=/(?:^|\n)[ \t]*:::page\b/
const plain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value)

function sheetRow(row:JazzCanvasRecord,snapshot:JazzCanvasSnapshot):boolean{
  const p=row.payload
  return row.kind==="node"&&row.boardId===snapshot.board_id&&p.id===row.id&&p.graphUid===snapshot.board_id&&
    typeof row.id==="string"&&!!row.id&&row.id.length<=256&&Number.isSafeInteger(row.version)&&row.version>0&&row.version<Number.MAX_SAFE_INTEGER&&p.version===row.version&&
    p.type==="note"&&plain(p.style)&&p.style.type==="sheet"&&
    (p.style.groupIds===undefined||Array.isArray(p.style.groupIds)&&p.style.groupIds.length===0)
}

export type OfflineSheetAncestor={id:string;version:number}

/** This slice admits direct pages and one nested page level. Resolve the
 * unique downloaded/canonical path from immediate parent to root. Never
 * derive identity from card text or an untrusted navigation parameter. */
export function offlineSheetAncestry(row:JazzCanvasRecord,snapshot:JazzCanvasSnapshot):OfflineSheetAncestor[]|undefined{
  const path:OfflineSheetAncestor[]=[],seen=new Set<string>()
  let current=row
  for(;;){
    if(seen.has(current.id)||!sheetRow(current,snapshot))return undefined
    seen.add(current.id)
    const matches=snapshot.entities.filter(candidate=>candidate.id===current.id)
    const actual=matches[0]
    if(matches.length!==1||!actual||!sheetRow(actual,snapshot)||actual.version!==current.version||
      actual.payload.sheetParentId!==current.payload.sheetParentId||
      Object.hasOwn(actual.payload,"sheetParentId")!==Object.hasOwn(current.payload,"sheetParentId")||
      Object.hasOwn(actual.payload,"parentId")!==Object.hasOwn(current.payload,"parentId")||
      actual.payload.parentId!==current.payload.parentId)return undefined
    if(!Object.hasOwn(current.payload,"sheetParentId"))
      return path.length>0&&current.payload.parentId==null?path:undefined
    const parentId=current.payload.sheetParentId
    if(typeof parentId!=="string"||!parentId||Object.hasOwn(current.payload,"parentId")||path.length>=2)return undefined
    const parents=snapshot.entities.filter(candidate=>candidate.id===parentId)
    if(parents.length!==1||!parents[0]||seen.has(parentId)||!sheetRow(parents[0],snapshot))return undefined
    current=parents[0];path.push({id:current.id,version:current.version})
  }
}

export function offlineSheetParent(row:JazzCanvasRecord,snapshot:JazzCanvasSnapshot):string|undefined{
  return offlineSheetAncestry(row,snapshot)?.[0]?.id
}

/** The optional marker is only present on nested drafts. Direct historical
 * entries must continue to resolve to a direct root child, not a new depth. */
export function validNestedSheetAncestry(path:unknown,entityId:string,parentId:string):path is OfflineSheetAncestor[]{
  return Array.isArray(path)&&path.length===2&&path.every(a=>plain(a)&&Object.keys(a).sort().join(",")==="id,version"&&
    typeof a.id==="string"&&!!a.id&&a.id.length<=256&&a.id!==entityId&&
    typeof a.version==="number"&&Number.isSafeInteger(a.version)&&a.version>0&&a.version<Number.MAX_SAFE_INTEGER)&&
    path[0].id===parentId&&path[0].id!==path[1].id
}
export function sameOfflineSheetAncestry(a:readonly OfflineSheetAncestor[]|undefined,b:readonly OfflineSheetAncestor[]|undefined):boolean{
  return a===undefined||b===undefined?a===b:Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&
    a.every((ancestor,index)=>!!ancestor&&!!b[index]&&ancestor.id===b[index].id&&ancestor.version===b[index].version)
}
export function matchesOfflineSheetAncestry(row:JazzCanvasRecord,snapshot:JazzCanvasSnapshot,parentId:string|undefined,captured?:readonly OfflineSheetAncestor[]):boolean{
  const path=offlineSheetAncestry(row,snapshot)
  return !!path&&path[0].id===parentId&&(captured===undefined?path.length===1:
    validNestedSheetAncestry(captured,row.id,parentId!)&&sameOfflineSheetAncestry(path,captured))
}

export function offlineSheetPages(snapshot:JazzCanvasSnapshot,parentId:string):JazzCanvasRecord[]{
  return snapshot.entities.filter(row=>offlineSheetParent(row,snapshot)===parentId)
}

export function validOfflineSheetBody(body:string):boolean{
  return typeof body==="string"&&body.length<=16000&&!assetRef.test(body)&&!pageDirective.test(body)
}

/** Only an existing leaf Sheet page's plain Markdown body can be edited. */
export function eligibleOfflineSheetMarkdown(row:JazzCanvasRecord,snapshot:JazzCanvasSnapshot):boolean{
  const content=row.payload.content
  return offlineSheetParent(row,snapshot)!==undefined&&
    !snapshot.entities.some(other=>other.payload.sheetParentId===row.id)&&
    !assetRef.test(JSON.stringify(row.payload))&&
    (content===undefined||plain(content)&&(Object.keys(content).length===0||
      typeof content.markdown==="string"&&validOfflineSheetBody(content.markdown)))
}
