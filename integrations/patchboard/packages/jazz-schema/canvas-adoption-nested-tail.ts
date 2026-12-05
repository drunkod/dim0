/** Shared client/server admission for a bounded folder-nested promotion tail.
 * One root folder and one ordinary child may change body Markdown. A second
 * bounded slice admits exactly two root folders and one ordinary child, and
 * allows only its parent to change between those existing folders. One root
 * or multiple immutable root folders with existing ordinary children admit
 * body-only edits up to the existing 500-entity snapshot limit.
 * Empty immutable root folders admit a sequence-only acknowledgement. All
 * other structural and asset-bearing nested snapshots remain unsupported.
 */
type Payload = Record<string, unknown>
type Entry = { kind: "node" | "link"; payload: Payload }
type Previous = Entry & { version: number }

const object = (value: unknown): Payload =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Payload : {}
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) :
  value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,canonical(v)])) : value
const stable = (value: unknown) => JSON.stringify(canonical(value))
const normalize = (payload: Payload) => ({...payload,version:1})
const stripBody = (payload: Payload) => {
  const next: Payload = normalize(payload)
  const content = {...object(next.content)}
  delete content.markdown
  if(Object.keys(content).length)next.content=content
  else delete next.content
  return next
}
const hasAsset = (payload: Payload) => /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(payload))
const style = (payload: Payload) => object(payload.style)
const ordinary = (row: Entry) => row.kind==="node" && row.payload.type==="note" &&
  ["rectangle","ellipse","diamond","text","sticky","note","sheet"].includes(String(style(row.payload).type)) &&
  !Object.hasOwn(row.payload,"sheetParentId") &&
  !(Array.isArray(style(row.payload).groupIds) && (style(row.payload).groupIds as unknown[]).length) &&
  !hasAsset(row.payload)
const invalid = (): never => { throw new Error("Only one existing folder-nested note Markdown edit or a parent-only move between two existing root folders or an immutable empty root folder or existing ordinary child body edits across immutable root folders within the snapshot limits is supported by this reconciliation slice") }

/** Strict parent-only tail. The immutable initial snapshot and acknowledged
 * baseline are independently fenced by the caller's receipt digests. Both
 * root folder records must stay at version 1; the child's canonical version
 * may advance through acknowledged moves. Never admit additions, links,
 * grouped/runtime notes, nested pages, assets, body or geometry edits here. */
function twoFolderMoveTailId(initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],allowUnchanged:boolean):string {
  if(initial.length!==3||previous.length!==3||desired.length!==3)return invalid()
  const validIds=(rows:readonly Entry[])=>rows.every(row=>typeof row.payload.id==="string"&&row.payload.id.length>0)&&new Set(rows.map(row=>row.payload.id)).size===3
  if(![initial,previous,desired].every(validIds))return invalid()
  const folders=initial.filter(row=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"&&
    row.payload.parentId==null&&!Object.hasOwn(row.payload,"sheetParentId")&&!hasAsset(row.payload)&&
    (style(row.payload).groupIds===undefined||(Array.isArray(style(row.payload).groupIds)&&(style(row.payload).groupIds as unknown[]).length===0)))
  if(folders.length!==2)return invalid()
  const folderIds=new Set(folders.map(row=>row.payload.id))
  const child=initial.find(row=>!folderIds.has(row.payload.id))
  if(!child||!ordinary(child)||!folderIds.has(child.payload.parentId))return invalid()
  const find=(rows:readonly Entry[],id:unknown)=>rows.find(row=>row.payload.id===id)
  for(const folder of folders){
    const base=previous.find(row=>row.payload.id===folder.payload.id),next=find(desired,folder.payload.id)
    if(!base||!next||base.kind!=="node"||next.kind!=="node"||base.version!==1||base.payload.version!==1||
      stable(normalize(base.payload))!==stable(normalize(folder.payload))||
      stable(normalize(next.payload))!==stable(normalize(folder.payload)))return invalid()
  }
  const base=previous.find(row=>row.payload.id===child.payload.id),next=find(desired,child.payload.id)
  if(!base||!next||!ordinary(base)||!ordinary(next)||!folderIds.has(base.payload.parentId)||!folderIds.has(next.payload.parentId)||
    !Number.isSafeInteger(base.version)||base.version<1||base.version>=Number.MAX_SAFE_INTEGER||base.payload.version!==base.version)return invalid()
  const withoutParent=(payload:Payload)=>{const copy:Payload=normalize(payload);delete copy.parentId;return copy}
  const body=object(child.payload.content).markdown
  if(typeof body!=="string"||body.length>16000||
    stable(withoutParent(child.payload))!==stable(withoutParent(base.payload))||
    stable(withoutParent(base.payload))!==stable(withoutParent(next.payload))||
    (!allowUnchanged&&base.payload.parentId===next.payload.parentId))return invalid()
  return child.payload.id as string
}

export function folderNestedAdoptionTailId(
  initial: readonly Entry[], previous: readonly Previous[], desired: readonly Entry[], allowUnchanged=false,
): string {
  if(initial.length===3)return twoFolderMoveTailId(initial,previous,desired,allowUnchanged)
  if(initial.length!==2||previous.length!==2||desired.length!==2)return invalid()
  const folder=initial.find(row=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"&&
    row.payload.parentId==null&&!Object.hasOwn(row.payload,"sheetParentId")&&!hasAsset(row.payload)&&
    !(Array.isArray(style(row.payload).groupIds)&&(style(row.payload).groupIds as unknown[]).length))
  if(!folder||typeof folder.payload.id!=="string")return invalid()
  const child=initial.find(row=>row!==folder)
  if(!child||!ordinary(child)||typeof child.payload.id!=="string"||child.payload.id===folder.payload.id||
    child.payload.parentId!==folder.payload.id)return invalid()
  const find=(rows:readonly Entry[],id:unknown)=>rows.find(row=>row.payload.id===id)
  const beforeFolder=previous.find(row=>row.payload.id===folder.payload.id),nextFolder=find(desired,folder.payload.id)
  const beforeChild=previous.find(row=>row.payload.id===child.payload.id),nextChild=find(desired,child.payload.id)
  if(!beforeFolder||!nextFolder||!beforeChild||!nextChild||beforeFolder.kind!=="node"||nextFolder.kind!=="node"||
    beforeFolder.version!==1||beforeFolder.payload.version!==1||
    stable(normalize(beforeFolder.payload))!==stable(normalize(folder.payload))||
    stable(normalize(nextFolder.payload))!==stable(normalize(folder.payload)))return invalid()
  if(!ordinary(beforeChild)||!ordinary(nextChild)||!Number.isSafeInteger(beforeChild.version)||beforeChild.version<1||
    beforeChild.payload.version!==beforeChild.version||
    stable(stripBody(child.payload))!==stable(stripBody(beforeChild.payload))||
    stable(stripBody(beforeChild.payload))!==stable(stripBody(nextChild.payload)))return invalid()
  const body=object(nextChild.payload.content).markdown
  if(typeof object(child.payload.content).markdown!=="string"||typeof object(beforeChild.payload.content).markdown!=="string"||typeof body!=="string"||(!allowUnchanged&&body===object(beforeChild.payload.content).markdown)||body.length>16000)return invalid()
  return child.payload.id
}

/** Immutable root folders with zero or multiple ordinary children, bounded
 * by the existing snapshot limits. Return exactly the allowed child IDs. An empty array
 * admits only unchanged empty folders, including sequence-only reconciliation.
 * No journal/fingerprint change; legacy single-child and two-folder cases remain. */
export function folderNestedAdoptionTailIds(
  initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],allowUnchanged=false,
):string[]{
  const rootFolder=(row:Entry)=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"&&
    row.payload.parentId==null&&!Object.hasOwn(row.payload,"sheetParentId")&&!hasAsset(row.payload)&&
    (style(row.payload).groupIds===undefined||(Array.isArray(style(row.payload).groupIds)&&(style(row.payload).groupIds as unknown[]).length===0))
  const folders=initial.filter(rootFolder)
  if([initial,previous,desired].some(rows=>rows.length>500))return invalid()
  // Preserve the established single-folder/single-child command exactly.
  // Wire snapshots remain independently bounded to 2 MiB by both callers.
  if(folders.length===1&&initial.length===2)return [folderNestedAdoptionTailId(initial,previous,desired,allowUnchanged)]
  if(!folders.length)return invalid()
  const validIds=(rows:readonly Entry[])=>rows.length===initial.length&&rows.every(row=>typeof row.payload.id==="string"&&row.payload.id.length>0)&&new Set(rows.map(row=>row.payload.id)).size===initial.length
  if(![initial,previous,desired].every(validIds))return invalid()
  const folderIds=new Set(folders.map(row=>row.payload.id))
  const children=initial.filter(row=>!folderIds.has(row.payload.id))
  const previousById=new Map(previous.map(row=>[row.payload.id,row]))
  const desiredById=new Map(desired.map(row=>[row.payload.id,row]))
  // The only structural command is the established two-folder/one-child
  // parent-only move, including replay after a previous acknowledged move.
  // Never combine a move with a body edit, or allow moves in larger forests.
  if(folders.length===2&&children.length===1){
    const child=children[0]!,base=previousById.get(child.payload.id),next=desiredById.get(child.payload.id)
    if(base?.payload.parentId!==child.payload.parentId||next?.payload.parentId!==base?.payload.parentId)
      return [twoFolderMoveTailId(initial,previous,desired,allowUnchanged)]
  }
  for(const folder of folders){
    const base=previousById.get(folder.payload.id),next=desiredById.get(folder.payload.id)
    if(!base||!next||!rootFolder(base)||!rootFolder(next)||base.version!==1||base.payload.version!==1||
      stable(normalize(base.payload))!==stable(normalize(folder.payload))||
      stable(normalize(next.payload))!==stable(normalize(folder.payload)))return invalid()
  }
  // Every folder is checked byte-for-byte modulo version; canonical versions stay 1.
  if(children.length===0)return []
  let changed=false
  for(const child of children){
    const base=previousById.get(child.payload.id),next=desiredById.get(child.payload.id)
    if(!base||!next||!ordinary(child)||!ordinary(base)||!ordinary(next)||
      !folderIds.has(child.payload.parentId)||base.payload.parentId!==child.payload.parentId||next.payload.parentId!==child.payload.parentId||
      (folders.length>1&&[child,base,next].some(row=>style(row.payload).groupIds!==undefined&&
        (!Array.isArray(style(row.payload).groupIds)||(style(row.payload).groupIds as unknown[]).length>0)))||
      !Number.isSafeInteger(base.version)||base.version<1||base.version>=Number.MAX_SAFE_INTEGER||base.payload.version!==base.version||
      stable(stripBody(child.payload))!==stable(stripBody(base.payload))||
      stable(stripBody(base.payload))!==stable(stripBody(next.payload)))return invalid()
    const firstBody=object(child.payload.content).markdown,oldBody=object(base.payload.content).markdown,body=object(next.payload.content).markdown
    if(typeof firstBody!=="string"||firstBody.length>16000||typeof oldBody!=="string"||oldBody.length>16000||
      typeof body!=="string"||body.length>16000)return invalid()
    if(body!==oldBody)changed=true
  }
  if(!allowUnchanged&&!changed)return invalid()
  return children.map(row=>String(row.payload.id)).sort()
}
