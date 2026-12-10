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

/** The bounded page slice is an existing direct child of a root Sheet.
 * It is not a canvas folder or a second coordinate space. Never infer
 * ownership from Markdown card text or a supplied navigation URL. */
export function offlineSheetParent(row:JazzCanvasRecord,snapshot:JazzCanvasSnapshot):string|undefined{
  const p=row.payload,id=p.sheetParentId
  if(typeof id!=="string"||!id||id===row.id||Object.hasOwn(p,"parentId")||!sheetRow(row,snapshot))return undefined
  const children=snapshot.entities.filter(candidate=>candidate.id===row.id),parents=snapshot.entities.filter(candidate=>candidate.id===id)
  if(children.length!==1||parents.length!==1||!sheetRow(children[0],snapshot)||children[0].version!==row.version||children[0].payload.sheetParentId!==id||
    Object.hasOwn(children[0].payload,"parentId")||!sheetRow(parents[0],snapshot)||Object.hasOwn(parents[0].payload,"sheetParentId")||parents[0].payload.parentId!=null)return undefined
  return id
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
