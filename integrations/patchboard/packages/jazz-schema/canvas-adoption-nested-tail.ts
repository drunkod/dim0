import folderLimits from "./canvas-folder-limits.json" with {type:"json"}

/** Shared client/server admission for a bounded folder-nested promotion tail.
 * One root folder and one ordinary child may change title/body Markdown. A second
 * bounded slice admits multiple root folders and ordinary children, and
 * allows existing ordinary child parents to change together, with title/body edits on moved children in the initial tail. Two existing nested sibling children under one root have the same initial moved-child text restriction. One root
 * or multiple immutable folders (including existing nested folders) with ordinary children admit
 * title and/or body Markdown edits up to the existing 500-entity snapshot limit.
 * Empty immutable folders admit a sequence-only acknowledgement. All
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
/** Strip only the editable Markdown values, retaining all other label and
 * content metadata. Missing plain labels are valid (the native caption can
 * create or clear one); an existing styled label cannot lose its metadata. */
const stripText = (payload:Payload) => {
  const next=stripBody(payload)
  const label={...object(next.label)}
  delete label.markdown
  if(Object.keys(label).length)next.label=label
  else delete next.label
  return next
}
const labelMarkdown=(payload:Payload)=>object(payload.label).markdown
const validLabel=(payload:Payload):boolean=>payload.label===undefined||
  (payload.label!==null&&typeof payload.label==="object"&&!Array.isArray(payload.label)&&
   typeof labelMarkdown(payload)==="string")
const validTitleChange=(first:Payload,base:Payload,next:Payload):boolean=>{
  if(![first,base,next].every(validLabel))return false
  // Preserve old unchanged titles, but enforce the existing versioned patch
  // limit on any newly acknowledged/proposed title. Empty/plain absence is
  // supported for caption clearing. Assets are already excluded by ordinary().
  const a=labelMarkdown(first),b=labelMarkdown(base),c=labelMarkdown(next)
  return (a===b||b===undefined||typeof b==="string"&&b.length<=2000)&&
    (b===c||c===undefined||typeof c==="string"&&c.length<=2000)
}
const hasAsset = (payload: Payload) => /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(payload))
const style = (payload: Payload) => object(payload.style)
const ordinary = (row: Entry) => row.kind==="node" && row.payload.type==="note" &&
  ["rectangle","ellipse","diamond","text","sticky","note","sheet"].includes(String(style(row.payload).type)) &&
  !Object.hasOwn(row.payload,"sheetParentId") &&
  !(Array.isArray(style(row.payload).groupIds) && (style(row.payload).groupIds as unknown[]).length) &&
  !hasAsset(row.payload)
const invalid = (): never => { throw new Error("Only one existing folder-nested note Markdown edit or a move among existing root folders with initial moved-child Markdown edits or one parent-only move between existing nested sibling folders or an immutable empty root folder or existing ordinary child title/body edits across immutable folders within the snapshot limits is supported by this reconciliation slice") }

/** Strict parent moves, with title/body edits only on initially moved children. The immutable initial snapshot and acknowledged
 * baseline are independently fenced by the caller's receipt digests. All
 * root folder records must stay at version 1; the child's canonical version
 * may advance through acknowledged moves. Never admit additions, links,
 * grouped/runtime notes, nested pages, assets, unrelated text or geometry edits here. */
function rootFolderMoveTailIds(initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],allowUnchanged:boolean):string[] {
  const count=initial.length
  if(count<3||count>500||previous.length!==count||desired.length!==count)return invalid()
  const validIds=(rows:readonly Entry[])=>rows.every(row=>typeof row.payload.id==="string"&&row.payload.id.length>0)&&new Set(rows.map(row=>row.payload.id)).size===count
  if(![initial,previous,desired].every(validIds))return invalid()
  const folders=initial.filter(row=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"&&
    row.payload.parentId==null&&!Object.hasOwn(row.payload,"sheetParentId")&&!hasAsset(row.payload)&&
    (style(row.payload).groupIds===undefined||(Array.isArray(style(row.payload).groupIds)&&(style(row.payload).groupIds as unknown[]).length===0)))
  if(folders.length<2||folders.length>folderLimits.maxFoldersPerLayer)return invalid()
  const folderIds=new Set(folders.map(row=>row.payload.id))
  const children=initial.filter(row=>!folderIds.has(row.payload.id))
  const baseById=new Map(previous.map(row=>[row.payload.id,row])),nextById=new Map(desired.map(row=>[row.payload.id,row]))
  for(const folder of folders){
    const base=baseById.get(folder.payload.id),next=nextById.get(folder.payload.id)
    if(!base||!next||base.kind!=="node"||next.kind!=="node"||base.version!==1||base.payload.version!==1||
      stable(normalize(base.payload))!==stable(normalize(folder.payload))||
      stable(normalize(next.payload))!==stable(normalize(folder.payload)))return invalid()
  }
  const withoutParentText=(payload:Payload)=>{const copy:Payload=stripText(payload);delete copy.parentId;return copy}
  const moved=new Set<string>(),priorMoved=new Set<string>(),changedIds=new Set<string>()
  let changed=false,newTextEdit=false
  for(const child of children){
    const base=baseById.get(child.payload.id),next=nextById.get(child.payload.id)
    if(!base||!next||![child,base,next].every(row=>ordinary(row)&&folderIds.has(row.payload.parentId)&&
      (style(row.payload).groupIds===undefined||Array.isArray(style(row.payload).groupIds)&&(style(row.payload).groupIds as unknown[]).length===0))||
      !Number.isSafeInteger(base.version)||base.version<1||base.version>=Number.MAX_SAFE_INTEGER||base.payload.version!==base.version)return invalid()
    const firstBody=object(child.payload.content).markdown,oldBody=object(base.payload.content).markdown,body=object(next.payload.content).markdown
    if(typeof firstBody!=="string"||firstBody.length>16000||typeof oldBody!=="string"||oldBody.length>16000||typeof body!=="string"||body.length>16000||
      !validTitleChange(child.payload,base.payload,next.payload)||
      stable(withoutParentText(child.payload))!==stable(withoutParentText(base.payload))||
      stable(withoutParentText(base.payload))!==stable(withoutParentText(next.payload)))return invalid()
    if(firstBody!==oldBody||labelMarkdown(child.payload)!==labelMarkdown(base.payload)){
      if(base.version===1)return invalid()
    }
    if(oldBody!==body||labelMarkdown(base.payload)!==labelMarkdown(next.payload)){
      if(base.payload.parentId===next.payload.parentId)return invalid()
      newTextEdit=true
    }
    // Every non-parent field has already been checked against the original.
    // Once acknowledged, a participant stays fenced even after returning to
    // its original parent. A versioned baseline is receipt-bound by caller.
    const participated=base.version>1||child.payload.parentId!==base.payload.parentId
    if(participated||base.payload.parentId!==next.payload.parentId)moved.add(String(child.payload.id))
    if(participated)priorMoved.add(String(child.payload.id))
    if(base.payload.parentId!==next.payload.parentId){changed=true;changedIds.add(String(child.payload.id))}
  }
  // A first parent-only tail may move existing children within the existing
  // snapshot bounds. An acknowledged batch permits only its participants to
  // move onward/back, never a new participant or combined structural/text edit.
  if((!allowUnchanged&&!changed)||newTextEdit&&priorMoved.size>0||
    (priorMoved.size>0&&[...changedIds].some(id=>!priorMoved.has(id))))return invalid()
  if(moved.size>0)return [...moved].sort()
  // Retain the old direct single-child allowUnchanged contract.
  if(allowUnchanged&&children.length===1)return [String(children[0]!.payload.id)]
  return invalid()
}

export function folderNestedAdoptionTailId(
  initial: readonly Entry[], previous: readonly Previous[], desired: readonly Entry[], allowUnchanged=false,
): string {
  if(initial.length===3)return rootFolderMoveTailIds(initial,previous,desired,allowUnchanged)[0]!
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
    !validTitleChange(child.payload,beforeChild.payload,nextChild.payload)||
    stable(stripText(child.payload))!==stable(stripText(beforeChild.payload))||
    stable(stripText(beforeChild.payload))!==stable(stripText(nextChild.payload)))return invalid()
  const body=object(nextChild.payload.content).markdown
  if(typeof object(child.payload.content).markdown!=="string"||typeof object(beforeChild.payload.content).markdown!=="string"||typeof body!=="string"||
    (!allowUnchanged&&body===object(beforeChild.payload.content).markdown&&labelMarkdown(beforeChild.payload)===labelMarkdown(nextChild.payload))||body.length>16000)return invalid()
  return child.payload.id
}

/** Immutable folder forests with zero or multiple ordinary children, bounded
 * by the existing snapshot limits. Return exactly the allowed child IDs. An empty array
 * admits only unchanged empty folders, including sequence-only reconciliation.
 * No journal/fingerprint change; legacy single-child and two-folder cases remain. */
export function folderNestedAdoptionTailIds(
  initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],allowUnchanged=false,
):string[]{
  const folderRow=(row:Entry)=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"&&
    !Object.hasOwn(row.payload,"sheetParentId")&&!hasAsset(row.payload)&&
    (style(row.payload).groupIds===undefined||(Array.isArray(style(row.payload).groupIds)&&(style(row.payload).groupIds as unknown[]).length===0))
  const folders=initial.filter(folderRow)
  if([initial,previous,desired].some(rows=>rows.length>500))return invalid()
  // Keep the old exact single-root-folder/single-child case.
  if(folders.length===1&&folders[0]!.payload.parentId==null&&initial.length===2)
    return [folderNestedAdoptionTailId(initial,previous,desired,allowUnchanged)]
  if(!folders.length)return invalid()
  const validIds=(rows:readonly Entry[])=>rows.length===initial.length&&rows.every(row=>typeof row.payload.id==="string"&&row.payload.id.length>0)&&new Set(rows.map(row=>row.payload.id)).size===initial.length
  if(![initial,previous,desired].every(validIds))return invalid()
  const folderIds=new Set(folders.map(row=>row.payload.id))
  const byFolder=new Map(folders.map(row=>[row.payload.id,row]))
  const nested=folders.some(row=>row.payload.parentId!=null)
  // Initial parent graph must resolve strictly to existing folders, with
  // no cycles and the same depth/layer quotas as the initial server adoption.
  // The canonical baseline and desired graph are later checked for equality
  // against every initial folder and every ordinary child's parent.
  const depths=new Map<unknown,number>(),visiting=new Set<unknown>()
  const layerCounts=new Map<unknown,number>()
  const depthOf=(id:unknown):number=>{
    const cached=depths.get(id)
    if(cached!==undefined)return cached
    const folder=byFolder.get(id)
    if(!folder||visiting.has(id))return invalid()
    visiting.add(id)
    const parent=folder.payload.parentId
    const depth=parent==null?0:typeof parent==="string"&&byFolder.has(parent)?depthOf(parent)+1:invalid()
    if(depth>=folderLimits.maxDepth)return invalid()
    visiting.delete(id);depths.set(id,depth)
    return depth
  }
  for(const folder of folders){
    depthOf(folder.payload.id)
    const parent=folder.payload.parentId??null,count=(layerCounts.get(parent)??0)+1
    if(count>folderLimits.maxFoldersPerLayer)return invalid()
    layerCounts.set(parent,count)
  }
  const children=initial.filter(row=>!folderIds.has(row.payload.id))
  const previousById=new Map(previous.map(row=>[row.payload.id,row]))
  const desiredById=new Map(desired.map(row=>[row.payload.id,row]))
  // The only structural command is existing ordinary children moving
  // among existing root folders. All other records are immutable.
  // Any initially moved root-folder child may edit only its Markdown title and/or body.
  // Nested siblings have a separate, two-participant contract below.
  if(!nested&&folders.length>=2&&children.length>0&&children.some(child=>
    previousById.get(child.payload.id)?.payload.parentId!==child.payload.parentId||
    desiredById.get(child.payload.id)?.payload.parentId!==previousById.get(child.payload.id)?.payload.parentId))
    return rootFolderMoveTailIds(initial,previous,desired,allowUnchanged)
  for(const folder of folders){
    const base=previousById.get(folder.payload.id),next=desiredById.get(folder.payload.id)
    if(!base||!next||!folderRow(base)||!folderRow(next)||base.version!==1||base.payload.version!==1||
      stable(normalize(base.payload))!==stable(normalize(folder.payload))||
      stable(normalize(next.payload))!==stable(normalize(folder.payload)))return invalid()
  }
  // Every folder is checked byte-for-byte modulo version; canonical versions stay 1.
  // The structural slice permits up to two ordinary children moving between
  // existing nested sibling folders under one root. maxDepth is currently 2, so
  // both direct parents must be siblings. Only initially moved children may
  // also edit Markdown title/body. No geometry/metadata/additions/folder
  // changes or new acknowledged participants.
  if(nested&&children.some(child=>
    previousById.get(child.payload.id)?.payload.parentId!==child.payload.parentId||
    desiredById.get(child.payload.id)?.payload.parentId!==previousById.get(child.payload.id)?.payload.parentId)){
    const withoutParentText=(payload:Payload)=>{const copy:Payload=stripText(payload);delete copy.parentId;return copy}
    const participantIds=new Set<string>()
    const hasAcknowledgedParticipant=children.some(child=>(previousById.get(child.payload.id)?.version??0)>1)
    let commonRoot:string|undefined
    let changed=false
    for(const child of children){
      const base=previousById.get(child.payload.id),next=desiredById.get(child.payload.id)
      if(!base||!next||![child,base,next].every(row=>ordinary(row)&&folderIds.has(row.payload.parentId)&&
        (style(row.payload).groupIds===undefined||Array.isArray(style(row.payload).groupIds)&&(style(row.payload).groupIds as unknown[]).length===0)&&
        typeof object(row.payload.content).markdown==="string"&&String(object(row.payload.content).markdown).length<=16000&&validLabel(row.payload))||
        !Number.isSafeInteger(base.version)||base.version<1||base.version>=Number.MAX_SAFE_INTEGER||base.payload.version!==base.version||
        !validTitleChange(child.payload,base.payload,next.payload)||
        stable(withoutParentText(child.payload))!==stable(withoutParentText(base.payload))||
        stable(withoutParentText(base.payload))!==stable(withoutParentText(next.payload)))return invalid()
      const firstBody=object(child.payload.content).markdown,oldBody=object(base.payload.content).markdown,body=object(next.payload.content).markdown
      if(base.version===1&&(child.payload.parentId!==base.payload.parentId||firstBody!==oldBody||
        labelMarkdown(child.payload)!==labelMarkdown(base.payload)))return invalid()
      const textChanged=oldBody!==body||labelMarkdown(base.payload)!==labelMarkdown(next.payload)
      if(textChanged&&(hasAcknowledgedParticipant||base.payload.parentId===next.payload.parentId))return invalid()
      if(base.version>1||child.payload.parentId!==base.payload.parentId||base.payload.parentId!==next.payload.parentId){
        const parents=[child,base,next].map(row=>byFolder.get(row.payload.parentId))
        const root=parents[0]?.payload.parentId
        if(typeof root!=="string"||!byFolder.has(root)||byFolder.get(root)?.payload.parentId!=null||
          parents.some(parent=>!parent||parent.payload.parentId!==root))return invalid()
        // An acknowledged participant is identified by its canonical version,
        // even after returning home. Do not recruit another child after any
        // structural acknowledgement. All participants share one top-level root.
        if(hasAcknowledgedParticipant&&base.version===1)return invalid()
        if(commonRoot!==undefined&&commonRoot!==root)return invalid()
        commonRoot=root
        participantIds.add(String(child.payload.id))
      }
      if(base.payload.parentId!==next.payload.parentId)changed=true
    }
    if(participantIds.size<1||participantIds.size>2||!allowUnchanged&&!changed)return invalid()
    return [...participantIds].sort()
  }
  if(children.length===0)return []
  let changed=false
  for(const child of children){
    const base=previousById.get(child.payload.id),next=desiredById.get(child.payload.id)
    if(!base||!next||!ordinary(child)||!ordinary(base)||!ordinary(next)||
      !folderIds.has(child.payload.parentId)||base.payload.parentId!==child.payload.parentId||next.payload.parentId!==child.payload.parentId||
      (depths.get(child.payload.parentId)??folderLimits.maxDepth)+1>folderLimits.maxDepth||
      (folders.length>1&&[child,base,next].some(row=>style(row.payload).groupIds!==undefined&&
        (!Array.isArray(style(row.payload).groupIds)||(style(row.payload).groupIds as unknown[]).length>0)))||
      !Number.isSafeInteger(base.version)||base.version<1||base.version>=Number.MAX_SAFE_INTEGER||base.payload.version!==base.version||
      !validTitleChange(child.payload,base.payload,next.payload)||
      stable(stripText(child.payload))!==stable(stripText(base.payload))||
      stable(stripText(base.payload))!==stable(stripText(next.payload)))return invalid()
    const firstBody=object(child.payload.content).markdown,oldBody=object(base.payload.content).markdown,body=object(next.payload.content).markdown
    if(typeof firstBody!=="string"||firstBody.length>16000||typeof oldBody!=="string"||oldBody.length>16000||
      typeof body!=="string"||body.length>16000)return invalid()
    if(body!==oldBody||labelMarkdown(base.payload)!==labelMarkdown(next.payload))changed=true
  }
  if(!allowUnchanged&&!changed)return invalid()
  return children.map(row=>String(row.payload.id)).sort()
}

/** A separate deliberately immutable initial folder+PDF slice. Preserve
 * existing root document/image and asset-free folder reconciliation rules. */
export function isFolderDocumentCapture(entities:readonly Entry[],documents:readonly {id:string}[]):boolean{
  return documents.length>0&&entities.some(row=>style(row.payload).type==="folder"||row.payload.parentId!=null||Object.hasOwn(row.payload,"sheetParentId"))
}
export function assertFrozenFolderDocumentCapture(
  initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],
  documents:readonly {id:string;title:string}[],hasImages:boolean,
):void{
  const fail=():never=>{throw Error("A folder PDF capture must retain one existing hierarchy, one or two PDFs and ordinary notes unchanged")}
  if(hasImages||documents.length<1||documents.length>2||documents.some(doc=>typeof doc.id!=="string"||!doc.id||! /\.pdf$/i.test(doc.title))||initial.length>500)return fail()
  const byDocument=new Map(documents.map(doc=>[doc.id,doc]))
  if(byDocument.size!==documents.length||new Set(documents.map(doc=>doc.title)).size!==documents.length)return fail()
  const byId=new Map(initial.map(row=>[row.payload.id,row]))
  const prior=new Map(previous.map(row=>[row.payload.id,row])),next=new Map(desired.map(row=>[row.payload.id,row]))
  if(byId.size!==initial.length||previous.length!==initial.length||desired.length!==initial.length||
    prior.size!==initial.length||next.size!==initial.length)return fail()
  const folder=(row:Entry)=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"
  const folders=initial.filter(folder),roots=folders.filter(row=>row.payload.parentId==null)
  if(roots.length!==1)return fail()
  const layers=new Map<unknown,number>(),depths=new Map<unknown,number>(),visiting=new Set<unknown>()
  const depthOf=(id:unknown):number=>{
    const cached=depths.get(id);if(cached!==undefined)return cached
    const row=byId.get(id)
    if(!row||!folder(row)||visiting.has(id))return fail()
    visiting.add(id)
    const parent=row.payload.parentId,depth=parent==null?0:depthOf(parent)+1
    if(depth>=folderLimits.maxDepth)return fail()
    visiting.delete(id);depths.set(id,depth);return depth
  }
  for(const row of folders){
    depthOf(row.payload.id)
    const parent=row.payload.parentId??null,count=(layers.get(parent)??0)+1
    if(count>folderLimits.maxFoldersPerLayer)return fail()
    layers.set(parent,count)
  }
  const matched=new Set<string>()
  for(const row of initial){
    const p=row.payload,id=p.id,base=prior.get(id),dest=next.get(id),s=style(p)
    if(typeof id!=="string"||!id||row.kind!=="node"||Object.hasOwn(p,"sheetParentId")||hasAsset(p)||
      s.groupIds!==undefined&&(!Array.isArray(s.groupIds)||s.groupIds.length>0)||
      !base||!dest||base.kind!==row.kind||dest.kind!==row.kind||base.version!==1||base.payload.version!==1||
      stable(normalize(p))!==stable(normalize(base.payload))||stable(normalize(p))!==stable(normalize(dest.payload)))return fail()
    if(p.parentId!=null){
      if(typeof p.parentId!=="string"||depthOf(p.parentId)+1>folderLimits.maxDepth)return fail()
    }
    if(folder(row))continue
    if(p.type==="document"){
      const doc=byDocument.get(id)
      if(!doc||matched.has(id)||s.type!=="rectangle"||object(p.label).markdown!==doc.title||
        object(object(p.properties).status).value!=="completed")return fail()
      matched.add(id)
    }else if(!ordinary(row))return fail()
  }
  if(matched.size!==byDocument.size)return fail()
}

/** Up to two existing folder-nested ordinary notes may change their caption
 * and/or body in the first text-bearing tail. Once acknowledged, the participant
 * set is fixed by versions even if text returns to its original values. The caller must fence the
 * baseline with the latest immutable receipt and compare every canonical row.
 * Initial capture admission continues to use the unchanged frozen validator. */
export function folderDocumentTextTailIds(
  initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],
  documents:readonly {id:string;title:string}[],hasImages:boolean,
):string[]{
  const fail=():never=>{throw Error("A folder PDF tail may change only the caption and/or body of up to two existing folder-nested ordinary notes; all other records must remain unchanged")}
  const first=initial.map(row=>({...row,version:1,payload:normalize(row.payload)}))
  assertFrozenFolderDocumentCapture(initial,first,initial,documents,hasImages)
  const prior=new Map(previous.map(row=>[row.payload.id,row])),next=new Map(desired.map(row=>[row.payload.id,row]))
  if(previous.length!==initial.length||desired.length!==initial.length||
    prior.size!==initial.length||next.size!==initial.length)return fail()
  const participants=new Set<string>()
  const acknowledged=new Set(previous.filter(row=>row.version>1).map(row=>row.payload.id))
  const body=(p:Payload)=>object(p.content).markdown
  const validContent=(p:Payload)=>p.content===undefined||
    (p.content!==null&&typeof p.content==="object"&&!Array.isArray(p.content)&&
      (body(p)===undefined||typeof body(p)==="string"))
  const groupFree=(p:Payload)=>style(p).groupIds===undefined||Array.isArray(style(p).groupIds)&&(style(p).groupIds as unknown[]).length===0
  for(const row of initial){
    const p=row.payload,id=p.id,base=prior.get(id),dest=next.get(id)
    if(typeof id!=="string"||!base||!dest||base.kind!==row.kind||dest.kind!==row.kind||
      !Number.isSafeInteger(base.version)||base.version<1||base.version>=Number.MAX_SAFE_INTEGER||base.payload.version!==base.version)return fail()
    const original=stable(normalize(p)),old=stable(normalize(base.payload)),updated=stable(normalize(dest.payload))
    if(base.version===1&&old!==original)return fail()
    if(base.version===1&&updated===original)continue
    // Frozen folders, document and root notes can never be participants.
    if(p.parentId==null||![row,base,dest].every(entry=>ordinary(entry)&&groupFree(entry.payload)&&validContent(entry.payload))||
      !validTitleChange(p,base.payload,dest.payload)||
      stable(stripText(p))!==stable(stripText(base.payload))||stable(stripText(p))!==stable(stripText(dest.payload)))return fail()
    const firstBody=body(p),previousBody=body(base.payload),desiredBody=body(dest.payload)
    // Keep exact replay compatibility for previously acknowledged body-only
    // tails. Caption-only edits need not initialize a missing Markdown body.
    if(firstBody!==previousBody&&(typeof previousBody!=="string"||previousBody.length>16000))return fail()
    if(previousBody!==desiredBody&&(typeof desiredBody!=="string"||desiredBody.length>16000))return fail()
    if(updated!==old&&desiredBody===previousBody&&labelMarkdown(dest.payload)===labelMarkdown(base.payload))return fail()
    participants.add(id)
    if(participants.size>2||acknowledged.size>0&&!acknowledged.has(id))return fail()
  }
  return [...participants]
}

/** Select a subpage-shaped capture, including invalid shapes. Callers must
 * validate the complete slice rather than treating this predicate as admission. */
export function hasSheetSubpageCapture(rows:readonly Entry[]):boolean {
  return rows.some(row=>Object.hasOwn(row.payload,"sheetParentId"))
}
const sheetId=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const normalizedSheetId=(id:string)=>id.replace(/-/g,"").toLowerCase()
const pageDirective=/(?:^|\n)[ \t]*:::page\b/
const validSheetContent=(payload:Payload,leaf:boolean)=>{
  if(payload.content===undefined)return true
  const body=payload.content
  if(body===null||typeof body!=="object"||Array.isArray(body))return false
  const markdown=object(body).markdown
  return typeof markdown==="string"&&(!leaf||markdown.length<=16000&&!pageDirective.test(markdown))
}
const sheetSubpageInvalid=():never=>{throw new Error("Only an unchanged asset-free root Sheet and one existing direct leaf Sheet with body-only edits are supported by this reconciliation slice")}

/** Exact two-record initial admission and reconciliation contract. The root
 * (including its original page reference) is immutable at version 1. Only the
 * leaf's standalone Markdown body may change; all identity and metadata fields
 * are preserved. No alias rewriting, additions, reparent, or link admission.
 * Empty editor content is represented by absent content by nodeToNote.
 * This is a pure validator; callers fence the authoritative baseline with
 * receipt digests and compare all live rows inside the Jazz transaction. */
export function sheetSubpageAdoptionTailIds(
  initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],boardId:string,
):string[]{
  const pair=(rows:readonly Entry[])=>{
    if(rows.length!==2)return sheetSubpageInvalid()
    const roots=rows.filter(row=>!Object.hasOwn(row.payload,"sheetParentId"))
    const leaves=rows.filter(row=>Object.hasOwn(row.payload,"sheetParentId"))
    if(roots.length!==1||leaves.length!==1)return sheetSubpageInvalid()
    const root=roots[0]!,leaf=leaves[0]!,rootId=root.payload.id,leafId=leaf.payload.id
    if(typeof rootId!=="string"||!sheetId.test(rootId)||typeof leafId!=="string"||!sheetId.test(leafId)||
      normalizedSheetId(rootId)===normalizedSheetId(leafId)||
      root.payload.parentId!=null||Object.hasOwn(leaf.payload,"parentId")||leaf.payload.sheetParentId!==rootId)return sheetSubpageInvalid()
    for(const row of [root,leaf]){
      const p=row.payload,st=p.style
      if(row.kind!=="node"||p.type!=="note"||p.graphUid!==boardId||
        !st||typeof st!=="object"||Array.isArray(st)||style(p).type!=="sheet"||
        !(style(p).groupIds===undefined||Array.isArray(style(p).groupIds)&&(style(p).groupIds as unknown[]).length===0)||
        p.deletedAt!=null||hasAsset(p)||!validLabel(p)||!validSheetContent(p,row===leaf))return sheetSubpageInvalid()
    }
    return {root,leaf,rootId,leafId}
  }
  const first=pair(initial),base=pair(previous),next=pair(desired)
  if([base,next].some(p=>p.rootId!==first.rootId||p.leafId!==first.leafId))return sheetSubpageInvalid()
  const root=previous.find(row=>row.payload.id===first.rootId)!
  const leaf=previous.find(row=>row.payload.id===first.leafId)!
  if(root.version!==1||root.payload.version!==1||
    !Number.isSafeInteger(leaf.version)||leaf.version<1||leaf.version>=Number.MAX_SAFE_INTEGER||leaf.payload.version!==leaf.version||
    stable(normalize(base.root.payload))!==stable(normalize(first.root.payload))||
    stable(normalize(next.root.payload))!==stable(normalize(first.root.payload))||
    stable(stripBody(base.leaf.payload))!==stable(stripBody(first.leaf.payload))||
    stable(stripBody(next.leaf.payload))!==stable(stripBody(first.leaf.payload))||
    leaf.version===1&&stable(normalize(base.leaf.payload))!==stable(normalize(first.leaf.payload)))return sheetSubpageInvalid()
  return stable(normalize(next.leaf.payload))===stable(normalize(base.leaf.payload))?[]:[first.leafId]
}
