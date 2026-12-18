import { useEffect, useLayoutEffect, useState } from "react"
import { Link, useParams, useSearch } from "@tanstack/react-router"
import { exportViewport } from "@canvas-harness/core"
import { useCopy } from "@/i18n"
import { Button } from "@/components/ui/button"
import { createBoardStore } from "../harness/store/create-board-store"
import { boardNodeTypes } from "../harness/node-types"
import { applyGraphToStore } from "../harness/persist/snapshot-load"
import { useBoardTheme } from "../harness/theme/use-board-theme"
import type { Graph } from "../types/board"
import type { JazzBoardReplicaRecord, JazzNoteOutboxRecord } from "../persist/local/idb"
import type { JazzCanvasRecord } from "./jazz-canvas-api"
import { eligibleOfflineSheetMarkdown,offlineSheetPages } from "./jazz-offline-sheet-page"
import { MarkdownSession, useMarkdownSession } from "./jazz-offline-markdown-session"
import { offlineLayer, offlineNodeKind, offlineNodeTitle } from "./jazz-offline-access"
import { readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import { offlineAssetDataUrl, offlineAssetIdFromUrl, offlineImageUrls, type ReplicaScope } from "./jazz-offline-replica"
import { eligibleOfflineMarkdown, readOfflineNoteBody, offlineGeometryParent, eligibleOfflinePosition, eligibleOfflineSize, readOfflineNotePosition, readOfflineNoteSize, listOfflineMarkdown, replayOfflineMarkdown, saveOfflineMarkdown, saveOfflinePosition, saveOfflineSize, eligibleOfflineTitle, offlineSavedText, validOfflineTitle, saveOfflineTitle, validOfflineTitleBody, saveOfflineTitleBody } from "./jazz-offline-markdown"

import { useDownloadedBoards } from "./use-downloaded-boards"
import { OfflineConflictControls } from "./jazz-offline-conflict-controls"
import { validConflictTextPatch,validConflictGeometryPatch,canAppendTitleDrafts,canAppendTitleAfterPosition,canAppendBodyAfterPosition,canAppendBodyAfterSize,canAppendTitleAfterSize,canAppendPositionDraft,canAppendSizeDraft,canAppendFolderGeometry,MAX_PENDING_TITLE_DRAFTS,isTitleConflictChain,isMixedConflictSuffix,type TitleConflictChain } from "./jazz-note-outbox"

/** Use the original shape/edge conversion and renderer in an isolated,
 * disposable store. Do not mount live custom-node code or any editing hooks. */
function OfflineCanvasPreview({graph,record,scope,entries}:{graph:Graph;record:JazzBoardReplicaRecord;scope:ReplicaScope;entries:JazzNoteOutboxRecord[]|null}) {
  const {t}=useCopy()
  const theme=useBoardTheme()
  const [url,setUrl]=useState<string|null>(null)
  useEffect(()=>{
    let active=true,created:string|undefined
    setUrl(null)
    const render=async()=>{
      const localGraph=structuredClone(graph)
      for(const row of entries??[])if(row.state==="pending"){
        const node=localGraph.nodes?.find(candidate=>String(candidate.id)===row.entityId)
        if(node&&(node.parentId??null)===(row.geometryParentId??null)&&"position" in row.patch){node.properties={...node.properties,nodePosition:{type:"position",position:{...row.patch.position}}}}
        if(node&&(node.parentId??null)===(row.geometryParentId??null)&&"size" in row.patch){node.properties={...node.properties,nodeSize:{type:"size",size:{...row.patch.size}}}}
      }
      const cache=new Map<string,HTMLImageElement>()
      for(const node of localGraph.nodes??[]) {
        const properties=node.properties as {imageUrl?:{image?:{url?:unknown}}}|undefined
        const source=properties?.imageUrl?.image?.url
        if(typeof source!=="string")continue
        const assetId=offlineAssetIdFromUrl(scope.boardId,source)
        const dataUrl=assetId&&offlineAssetDataUrl(record,scope,assetId)
        if(properties?.imageUrl?.image)properties.imageUrl.image.url=dataUrl??""
        if(dataUrl&&!cache.has(dataUrl)){
          const image=new Image();image.src=dataUrl
          try{await image.decode();if(active)cache.set(dataUrl,image)}catch{/* Invalid bitmap: no network fallback. */}
        }
      }
      if(!active)return
      const store=createBoardStore({nodeTypes:[...boardNodeTypes]})
      applyGraphToStore(store,localGraph,{mode:"replace"})
      const nodes=store.getAllNodes().filter(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)&&Number.isFinite(n.w)&&Number.isFinite(n.h))
      if(!nodes.length)return
      const x=Math.min(...nodes.map(n=>n.x))-40,y=Math.min(...nodes.map(n=>n.y))-40
      const w=Math.max(1,Math.max(...nodes.map(n=>n.x+n.w))-x+40),h=Math.max(1,Math.max(...nodes.map(n=>n.y+n.h))-y+40)
      const scale=Math.min(1,1400/Math.max(w,h))
      if(!Number.isFinite(scale)||scale<=0)return
      const blob=await exportViewport(store,{x,y,w,h},{scale,assetCache:{getImage:(src)=>cache.get(src)??null,getIcon:()=>null,dispose:()=>cache.clear()},theme:theme.resolver,backgroundColor:theme.background.color})
      if(active&&sameOfflineIdentity(scope,readOfflineIdentity())){created=URL.createObjectURL(blob);setUrl(created)}
    }
    void render().catch(()=>{if(active)setUrl(null)})
    return ()=>{active=false;if(created)URL.revokeObjectURL(created)}
  },[graph,record,scope,theme,entries])
  return url?<img className="max-h-[55vh] w-full object-contain rounded-md border" src={url} alt={t("Downloaded canvas preview")} />:null
}

function OfflineCachedImage({src,title}:{src:string;title:string}) {
  const {t}=useCopy()
  const [failed,setFailed]=useState(false)
  return failed?<p>{t("Image not available offline")}</p>:
    <img alt={title} src={src} data-testid="offline-cached-image" className="mb-2 max-h-64 max-w-full object-contain" onError={()=>setFailed(true)}/>
}

function OfflineImages({node,record,scope,title}:{node:Record<string,unknown>;record:JazzBoardReplicaRecord;scope:ReplicaScope;title:string}) {
  const {t}=useCopy()
  if(!sameOfflineIdentity(scope,readOfflineIdentity()))return null
  const sources=offlineImageUrls(node)
  const ids=[...new Set(sources.map(source=>offlineAssetIdFromUrl(scope.boardId,source)).filter((id):id is string=>!!id))]
  const images=ids.flatMap(id=>{const src=offlineAssetDataUrl(record,scope,id);return src?[{id,src}]:[]})
  return <>
    {images.map(({id,src})=><OfflineCachedImage key={id} src={src} title={title}/>)}
    {(images.length<ids.length||(offlineNodeKind(node)==="image"&&images.length===0))&&<p>{t("Image not available offline")}</p>}
  </>
}

/** Local drafts are separate from the historical replica. Load at board scope,
 * not when a user opens an article, and replay only through the receipt API. */
function useOfflineMarkdown(scope:ReplicaScope,online:boolean) {
  const {subjectId,accountId,boardId}=scope
  const [entries,setEntries]=useState<JazzNoteOutboxRecord[]|null>(null)
  const [synced,setSynced]=useState(false)
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    let active=true
    const exact={subjectId,accountId,boardId}
    const run=async()=>{
      const rows=await listOfflineMarkdown(exact)
      if(!active||!sameOfflineIdentity(exact,readOfflineIdentity()))return
      setEntries(rows)
      setSynced(false)
      if(!online||!rows.some(row=>row.state==="pending"))return
      const result=await replayOfflineMarkdown(exact)
      if(!active||!sameOfflineIdentity(exact,readOfflineIdentity()))return
      // An unavailable identity may return no result; reload the durable rows.
      const current=await listOfflineMarkdown(exact)
      if(active&&sameOfflineIdentity(exact,readOfflineIdentity())){
        setEntries(current)
        // Replay reports any acknowledged draft, not completion of the whole board.
        setSynced(result.synced && current.length === 0)
      }
    }
    void run().catch(()=>{})
    return()=>{active=false}
  },[subjectId,accountId,boardId,online,revision])
  const onResolved=(oldId:string|string[],next:JazzNoteOutboxRecord|JazzNoteOutboxRecord[]|null)=>{
    const removed=new Set(Array.isArray(oldId)?oldId:[oldId])
    const replacements=Array.isArray(next)?next:next?[next]:[]
    const inserted=new Set(replacements.map(row=>row.id))
    setEntries(rows=>[...(rows??[]).filter(item=>!removed.has(item.id)&&!inserted.has(item.id)),...replacements])
    setRevision(value=>value+1)
  }
  return {entries,synced,onResolved,onSaved:(row:JazzNoteOutboxRecord)=>{setEntries(rows=>[...(rows??[]).filter(item=>item.id!==row.id),row]);setRevision(value=>value+1)}}
}

/** The downloaded role permits local drafts only. Replay rechecks live access. */
function allowsLocalDrafts({ snapshot }: JazzBoardReplicaRecord, online: boolean) {
  return !online && snapshot.public_read !== true && (snapshot.role === "owner" || snapshot.role === "member")
}

/** Keep uncommitted inputs in the editor until the user saves or cancels. */
function OfflineMarkdownNote({entity,record,scope,online,entries,onSaved,onTextHold}:{onTextHold:(held:boolean)=>void;entity:JazzCanvasRecord;record:JazzBoardReplicaRecord;scope:ReplicaScope;online:boolean;entries:JazzNoteOutboxRecord[]|null;onSaved:(entry:JazzNoteOutboxRecord)=>void}) {
  const {t}=useCopy()
  const session = useMarkdownSession()
  const restored = session?.restore?.noteId === entity.id ? session.restore : null
  const [editing,setEditing]=useState<"markdown"|"position"|"size"|"title"|"title-body"|null>(restored ? "markdown" : null)
  const [draft,setDraft]=useState(restored?.text ?? "")
  const [bodyDraft,setBodyDraft]=useState("")
  const [predecessor,setPredecessor]=useState<readonly JazzNoteOutboxRecord[]|undefined>(restored?.tracksPredecessors ? [] : undefined)
  const [x,setX]=useState("")
  const [y,setY]=useState("")
  const [width,setWidth]=useState("")
  const [height,setHeight]=useState("")
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState(false)
  const noteEntries=(entries??[]).filter(candidate=>candidate.entityId===entity.id).sort((a,b)=>a.expectedVersion-b.expectedVersion)
  const entry=noteEntries.at(-1),hasConflict=noteEntries.some(row=>row.state==="conflict")
  const geometryParent=offlineGeometryParent(entity,record.snapshot)
  const positionEntry=noteEntries.find(row=>"position" in row.patch&&(row.geometryParentId??null)===geometryParent)
  const sizeEntry=noteEntries.find(row=>"size" in row.patch&&(row.geometryParentId??null)===geometryParent)
  const position=readOfflineNotePosition(entity.payload)
  const size=readOfflineNoteSize(entity.payload)
  const offlineWritable=entries!==null&&allowsLocalDrafts(record,online)
  const effective=offlineSavedText(entity,noteEntries)
  const body=effective.body
  // Paired drafts already appear in the card summary. Keep its downloaded
  // version available for comparison without changing the editable values.
  const pairedPreview=noteEntries.some(row=>"label_markdown" in row.patch&&"content_markdown" in row.patch)
  const downloadedBody=readOfflineNoteBody(entity.payload)
  const bodyMixedEligible=eligibleOfflineTitle(entity)&&eligibleOfflinePosition(entity,record.snapshot)&&(!sizeEntry||eligibleOfflineSize(entity,record.snapshot))
  const sheetPage=eligibleOfflineSheetMarkdown(entity,record.snapshot)
  const markdownEligible=eligibleOfflineMarkdown(entity)||sheetPage
  const canMarkdown=offlineWritable&&markdownEligible&&(!entry||bodyMixedEligible&&
    (typeof geometryParent==="string"?canAppendFolderGeometry(scope,entity.id,entity.version,geometryParent,noteEntries,"body"):
      geometryParent===null&&(canAppendBodyAfterPosition(scope,entity.id,entity.version,noteEntries)||
        eligibleOfflineSize(entity)&&canAppendBodyAfterSize(scope,entity.id,entity.version,noteEntries))))
  const title=effective.title
  // An empty numeric input is also unsaved, even when the original was zero.
  // Restoring an equivalent number releases navigation without a write.
  const changedNumber = (input: string, original: number) => input.trim() === "" || Number(input) !== original
  const holdText = (editing==="markdown" && (!online || restored!==null) && (saving || draft!==body)) ||
    (editing==="title" && (saving || draft!==title)) ||
    (editing==="title-body" && (saving || draft!==title || bodyDraft!==body)) ||
    (editing==="position" && (saving || !!position && (changedNumber(x, position.x) || changedNumber(y, position.y)))) ||
    (editing==="size" && (saving || !!size && (changedNumber(width, size.width) || changedNumber(height, size.height))))
  useLayoutEffect(()=>{
    if(!holdText)return
    onTextHold(true)
    return ()=>onTextHold(false)
  },[holdText,onTextHold])
  const folderTitle=typeof geometryParent==="string"&&eligibleOfflinePosition(entity,record.snapshot)
  const legacyRenamePair=offlineWritable&&eligibleOfflineTitle(entity)&&title!==null&&
    (!entry||canAppendTitleDrafts(scope,entity.id,entity.version,noteEntries)||
      eligibleOfflinePosition(entity)&&(!sizeEntry||eligibleOfflineSize(entity))&&canAppendTitleAfterPosition(scope,entity.id,entity.version,noteEntries)||
      eligibleOfflineSize(entity)&&(!positionEntry||eligibleOfflinePosition(entity))&&canAppendTitleAfterSize(scope,entity.id,entity.version,noteEntries))
  const canRenamePair=folderTitle?offlineWritable&&eligibleOfflineTitle(entity)&&title!==null&&
    (!entry||(!sizeEntry||eligibleOfflineSize(entity,record.snapshot))&&canAppendFolderGeometry(scope,entity.id,entity.version,geometryParent,noteEntries,"title-body")||
      legacyRenamePair&&!noteEntries.some(row=>row.geometryParentId!==undefined)):legacyRenamePair
  const canRename=folderTitle?offlineWritable&&eligibleOfflineTitle(entity)&&title!==null&&
    (!entry||(!sizeEntry||eligibleOfflineSize(entity,record.snapshot))&&canAppendFolderGeometry(scope,entity.id,entity.version,geometryParent,noteEntries,"title")||
      legacyRenamePair&&!noteEntries.some(row=>row.geometryParentId!==undefined)):legacyRenamePair
  const validRename=validOfflineTitle(draft)&&draft!==title
  const validPair=validOfflineTitleBody(draft,bodyDraft)&&(draft!==title||bodyDraft!==effective.body)
  const canMove=offlineWritable&&eligibleOfflinePosition(entity,record.snapshot)&&!!position&&
    (!entry||typeof geometryParent==="string"&&(!sizeEntry||eligibleOfflineSize(entity,record.snapshot))&&
      (!noteEntries.some(row=>"content_markdown" in row.patch||"label_markdown" in row.patch)||eligibleOfflineTitle(entity))&&canAppendFolderGeometry(scope,entity.id,entity.version,geometryParent,noteEntries,"position")||
      geometryParent===null&&eligibleOfflineTitle(entity)&&(!sizeEntry||eligibleOfflineSize(entity))&&canAppendPositionDraft(scope,entity.id,entity.version,noteEntries))
  const canResize=offlineWritable&&eligibleOfflineSize(entity,record.snapshot)&&!!size&&
    (!entry||typeof geometryParent==="string"&&(!noteEntries.some(row=>"content_markdown" in row.patch||"label_markdown" in row.patch)||eligibleOfflineTitle(entity))&&
      (!positionEntry||eligibleOfflinePosition(entity,record.snapshot))&&(!noteEntries.some(row=>"label_markdown" in row.patch)||eligibleOfflinePosition(entity,record.snapshot))&&canAppendFolderGeometry(scope,entity.id,entity.version,geometryParent,noteEntries,"size")||
      geometryParent===null&&eligibleOfflineTitle(entity)&&(!positionEntry||eligibleOfflinePosition(entity))&&canAppendSizeDraft(scope,entity.id,entity.version,noteEntries))
  const nextSize={width:Number(width),height:Number(height)}
  const validResize=!!size&&width.trim()!==""&&height.trim()!==""&&Number.isFinite(nextSize.width)&&Number.isFinite(nextSize.height)&&
    nextSize.width>=Math.max(1,Number(entity.payload.minWidth??1))&&nextSize.height>=Math.max(1,Number(entity.payload.minHeight??1))&&nextSize.width<=10000&&nextSize.height<=10000&&(nextSize.width!==size.width||nextSize.height!==size.height)
  const next={x:Number(x),y:Number(y)}
  const validMove=!!position&&x.trim()!==""&&y.trim()!==""&&Number.isFinite(next.x)&&Number.isFinite(next.y)&&
    Math.abs(next.x)<=1e6&&Math.abs(next.y)<=1e6&&(next.x!==position.x||next.y!==position.y)
  // Only an ordinary, standalone body edit has a single revision to validate.
  const changeMarkdown = (text: string) => {
    setDraft(text)
    session?.remember(!sheetPage && !noteEntries.length && text !== body ? {
      ...scope, noteId: entity.id, version: entity.version, base: body, text,
      parentId: typeof entity.payload.parentId === "string" ? entity.payload.parentId : null,
      tracksPredecessors: predecessor !== undefined,
    } : null)
  }
  const save=async()=>{
    if(saving||editing==="markdown"&&(!offlineWritable||!markdownEligible)||editing==="title"&&(!offlineWritable||!eligibleOfflineTitle(entity)||!validRename)||editing==="title-body"&&(!offlineWritable||!eligibleOfflineTitle(entity)||!validPair)||editing==="position"&&(!offlineWritable||!eligibleOfflinePosition(entity,record.snapshot)||!validMove)||editing==="size"&&(!offlineWritable||!eligibleOfflineSize(entity,record.snapshot)||!validResize)||!editing)return
    const finishMarkdownSave = editing === "markdown" ? session?.captureSave(scope, entity.id, draft) : undefined
    setSaving(true);setError(false)
    try{
      const saved=editing==="markdown"?await saveOfflineMarkdown(record,scope,entity.id,draft,predecessor):editing==="title"?await saveOfflineTitle(record,scope,entity.id,draft,predecessor):editing==="title-body"?await saveOfflineTitleBody(record,scope,entity.id,draft,bodyDraft,predecessor):editing==="position"?await saveOfflinePosition(record,scope,entity.id,next,predecessor):await saveOfflineSize(record,scope,entity.id,nextSize,predecessor)
      if(sameOfflineIdentity(scope,readOfflineIdentity())){finishMarkdownSave?.();onSaved(saved);setEditing(null);setPredecessor(undefined)}
    }catch{setError(true)}
    finally{setSaving(false)}
  }
  return <>
    {pairedPreview ? downloadedBody!==body&&<>
      <p>{t("Downloaded body")}</p>
      <p className="whitespace-pre-wrap select-text">{downloadedBody}</p>
    </> : <p className="whitespace-pre-wrap select-text">{body}</p>}
    {position&&<p>{t("Downloaded position:")} <span>{position.x}, {position.y}</span></p>}
    {size&&<p>{t("Downloaded size:")} <span>{size.width}, {size.height}</span></p>}
    {entry&&<p role="status">{t(hasConflict?"Draft needs attention":"Pending sync")}</p>}
    {offlineWritable&&noteEntries.length>=MAX_PENDING_TITLE_DRAFTS&&!hasConflict&&<p role="status">{t("Offline draft limit reached ({{count}}). Reconnect before saving another edit.",{count:MAX_PENDING_TITLE_DRAFTS})}</p>}
    {positionEntry&&"position" in positionEntry.patch&&<p className="select-text">{t("Draft position: {{x}}, {{y}}",{x:String(positionEntry.patch.position.x),y:String(positionEntry.patch.position.y)})}</p>}
    {noteEntries.some(row=>row.mixedAfter!==undefined)&&(noteEntries.length>=2||typeof geometryParent==="string")&&<ol className="list-decimal pl-5">
      {noteEntries.map((row,index)=><li key={row.id}>{t(noteEntries.length===1?"Pending sync":index===0?"First saved draft":index===1?"Second saved draft":"Saved draft {{number}}",{number:index+1})}: {t("position" in row.patch?"Move offline note":"size" in row.patch?"Resize offline note":row.boundBody?"Edit offline Markdown":"label_markdown" in row.patch&&!("content_markdown" in row.patch)?"Rename":"Edit title and body")}</li>)}
    </ol>}
    {sizeEntry&&"size" in sizeEntry.patch&&<p className="select-text">{t("Draft size: {{width}}, {{height}}",{width:String(sizeEntry.patch.size.width),height:String(sizeEntry.patch.size.height)})}</p>}
    {!editing&&<div className="flex flex-wrap gap-2">
      {canRename&&title!==null&&<Button variant="outline" onClick={()=>{setPredecessor(entry?structuredClone(noteEntries):folderTitle?[]:undefined);setDraft(title);setEditing("title");setError(false)}}>{t("Rename")}</Button>}
      {canRenamePair&&title!==null&&<Button variant="outline" onClick={()=>{setPredecessor(entry?structuredClone(noteEntries):folderTitle?[]:undefined);setDraft(title);setBodyDraft(effective.body);setEditing("title-body");setError(false)}}>{t("Edit title and body")}</Button>}
      {canMarkdown&&<Button variant="outline" onClick={()=>{setPredecessor(bodyMixedEligible?structuredClone(noteEntries):undefined);setDraft(body);setEditing("markdown");setError(false)}}>{t("Edit offline Markdown")}</Button>}
      {canMove&&position&&<Button variant="outline" onClick={()=>{setPredecessor(structuredClone(noteEntries));setX(String(position.x));setY(String(position.y));setEditing("position");setError(false)}}>{t("Move offline note")}</Button>}
      {canResize&&size&&<Button variant="outline" onClick={()=>{setPredecessor(structuredClone(noteEntries));setWidth(String(size.width));setHeight(String(size.height));setEditing("size");setError(false)}}>{t("Resize offline note")}</Button>}
    </div>}
    {editing==="title"&&offlineWritable&&eligibleOfflineTitle(entity)&&<div className="grid gap-2">
      <input aria-label={t("Rename")} value={draft} readOnly={saving} maxLength={2000} onChange={event=>setDraft(event.target.value)} className="w-full rounded-md border bg-background p-2"/>
      <Button variant="outline" disabled={saving||!validRename} onClick={()=>void save()}>{t("Save offline draft")}</Button>
      {error&&<p role="alert">{t("Could not save offline draft. Your text is retained in the editor.")}</p>}
    </div>}
    {editing==="title-body"&&offlineWritable&&eligibleOfflineTitle(entity)&&<div className="grid gap-2">
      <label>{t("Rename")}<input aria-label={t("Rename")} value={draft} readOnly={saving} maxLength={2000} onChange={event=>setDraft(event.target.value)} className="w-full rounded-md border bg-background p-2"/></label>
      <label>{t("Offline Markdown draft")}<textarea aria-label={t("Offline Markdown draft")} value={bodyDraft} readOnly={saving} maxLength={16000} onChange={event=>setBodyDraft(event.target.value)} className="min-h-40 w-full rounded-md border bg-background p-2"/></label>
      <Button variant="outline" disabled={saving||!validPair} onClick={()=>void save()}>{t("Save offline draft")}</Button>
      {error&&<p role="alert">{t("Could not save offline draft. Your text is retained in the editor.")}</p>}
    </div>}
    {editing==="markdown"&&(offlineWritable||restored)&&markdownEligible&&<div className="grid gap-2">
      <textarea aria-label={t("Offline Markdown draft")} value={draft} readOnly={saving||!offlineWritable} maxLength={16000} onChange={event=>changeMarkdown(event.target.value)} className="min-h-40 w-full rounded-md border bg-background p-2"/>
      {offlineWritable&&<Button variant="outline" disabled={saving||draft===body} onClick={()=>void save()}>{t("Save offline draft")}</Button>}
      {error&&<p role="alert">{t("Could not save offline draft. Your text is retained in the editor.")}</p>}
    </div>}
    {editing==="position"&&offlineWritable&&eligibleOfflinePosition(entity,record.snapshot)&&<div className="grid gap-2">
      <label>{t("Offline X")}<input aria-label={t("Offline X")} type="number" step="any" readOnly={saving} value={x} onChange={event=>setX(event.target.value)} className="ml-2 rounded border px-2"/></label>
      <label>{t("Offline Y")}<input aria-label={t("Offline Y")} type="number" step="any" readOnly={saving} value={y} onChange={event=>setY(event.target.value)} className="ml-2 rounded border px-2"/></label>
      <Button variant="outline" disabled={saving||!validMove} onClick={()=>void save()}>{t("Save offline position")}</Button>
      {error&&<p role="alert">{t("Could not save offline position. The original position is unchanged.")}</p>}
    </div>}
    {editing==="size"&&offlineWritable&&eligibleOfflineSize(entity,record.snapshot)&&<div className="grid gap-2">
      <label>{t("Offline width")}<input aria-label={t("Offline width")} type="number" step="any" readOnly={saving} value={width} onChange={event=>setWidth(event.target.value)} className="ml-2 rounded border px-2"/></label>
      <label>{t("Offline height")}<input aria-label={t("Offline height")} type="number" step="any" readOnly={saving} value={height} onChange={event=>setHeight(event.target.value)} className="ml-2 rounded border px-2"/></label>
      <Button variant="outline" disabled={saving||!validResize} onClick={()=>void save()}>{t("Save offline size")}</Button>
      {error&&<p role="alert">{t("Could not save offline size. The original size is unchanged.")}</p>}
    </div>}
    {holdText&&<p role="status">{t(online
      ? "This draft is read-only while online. Copy it before choosing Cancel, or go offline to save it."
      : "Save your offline draft or cancel your changes before leaving this note.")}</p>}
    {editing&&<Button variant="ghost" disabled={saving} onClick={()=>{session?.remember(null);setEditing(null);setPredecessor(undefined);setError(false)}}>{t("Cancel")}</Button>}
  </>
}

function reviewableConflict(row:JazzNoteOutboxRecord,entries:JazzNoteOutboxRecord[]):boolean {
  return row.sheetParentId===undefined&&row.state==="conflict"&&row.mixedAfter===undefined&&(validConflictTextPatch(row.patch)||validConflictGeometryPatch(row.patch))&&entries.filter(candidate=>candidate.entityId===row.entityId).length===1
}
function reviewableChain(scope:ReplicaScope,row:JazzNoteOutboxRecord,entries:JazzNoteOutboxRecord[]):TitleConflictChain|null{
  const pair=entries.filter(candidate=>candidate.entityId===row.entityId).sort((a,b)=>a.expectedVersion-b.expectedVersion)
  return isTitleConflictChain(scope,pair)&&pair[0].id===row.id?pair:null
}
function reviewableMixed(scope:ReplicaScope,row:JazzNoteOutboxRecord,entries:JazzNoteOutboxRecord[]):JazzNoteOutboxRecord[]|null{
  const suffix=entries.filter(candidate=>candidate.entityId===row.entityId).sort((a,b)=>a.expectedVersion-b.expectedVersion)
  return isMixedConflictSuffix(scope,suffix)&&suffix[0].id===row.id?suffix:null
}
function OfflineConflictList({scope,entries,onResolved}:{scope:ReplicaScope;entries:JazzNoteOutboxRecord[]|null;
  onResolved:(oldId:string|string[],next:JazzNoteOutboxRecord|JazzNoteOutboxRecord[]|null)=>void}){
  const {t}=useCopy()
  const rows=entries??[]
  const conflicts=rows.filter(row=>reviewableConflict(row,rows))
  const sheetConflicts=rows.filter(row=>row.sheetParentId!==undefined&&row.state==="conflict")
  const mixed=rows.filter(row=>reviewableMixed(scope,row,rows)!==null)
  const chained=rows.filter(row=>rows.filter(other=>other.entityId===row.entityId).length>1&&
    rows.some(other=>other.entityId===row.entityId&&other.state==="conflict"))
  if((!conflicts.length&&!chained.length&&!mixed.length&&!sheetConflicts.length)||!sameOfflineIdentity(scope,readOfflineIdentity()))return null
  return <section aria-label={t("Review offline conflicts")} className="grid gap-3">
    <h2 className="text-lg font-medium">{t("Review offline conflicts")}</h2>
    {sheetConflicts.map(row=><article key={JSON.stringify([scope.subjectId,row.id])} data-conflict-entity-id={row.entityId} className="grid gap-2 rounded-md border p-3 break-words">
      <p>{t("Note ID")}: {row.entityId}</p>
      {"content_markdown" in row.patch&&<p className="whitespace-pre-wrap select-text">{row.patch.content_markdown}</p>}
      <p role="status">{t("Draft needs attention")}</p>
      {rows.filter(candidate=>candidate.entityId===row.entityId).length===1&&<OfflineConflictControls scope={scope} row={row} onResolved={onResolved}/>}
    </article>)}
    {chained.length>0&&<div aria-label={t("Recoverable offline drafts")} className="grid gap-2">
      {chained.map(row=><article key={row.id} className="grid gap-1 rounded-md border p-3 break-words">
        <p>{t("Note ID")}: {row.entityId}</p>
        {"label_markdown" in row.patch&&<p className="whitespace-pre-wrap select-text">{t("Rename")}: <span>{row.patch.label_markdown}</span></p>}
        {"content_markdown" in row.patch&&<p className="whitespace-pre-wrap select-text">{row.patch.content_markdown}</p>}
        {"position" in row.patch&&<p>{t("Draft position: {{x}}, {{y}}",{x:String(row.patch.position.x),y:String(row.patch.position.y)})}</p>}
        {"size" in row.patch&&<p>{t("Draft size: {{width}}, {{height}}",{width:String(row.patch.size.width),height:String(row.patch.size.height)})}</p>}
        <p role="status">{t(row.state==="conflict"?"Draft needs attention":"Pending sync")}</p>
      </article>)}
      {chained.map(row=>{
        const pair=reviewableChain(scope,row,rows)
        return pair?<article key={JSON.stringify(pair.map(entry=>[entry.id,entry.state]))} data-conflict-entity-id={row.entityId} className="grid gap-2 rounded-md border p-3 break-words">
          <p>{t("Note ID")}: {row.entityId}</p>
          <OfflineConflictControls scope={scope} row={row} chain={pair} onResolved={onResolved}/>
        </article>:null
      })}
    </div>}
    {mixed.map(row=><article key={JSON.stringify(reviewableMixed(scope,row,rows)!.map(entry=>[entry.id,entry.state]))} data-conflict-entity-id={row.entityId} className="grid gap-2 rounded-md border p-3 break-words">
      <p>{t("Note ID")}: {row.entityId}</p>
      <OfflineConflictControls scope={scope} row={row} mixed={reviewableMixed(scope,row,rows)!} onResolved={onResolved}/>
    </article>)}
    {conflicts.map(row=><article key={JSON.stringify([scope.subjectId,row.id])} data-conflict-entity-id={row.entityId} className="grid gap-2 rounded-md border p-3 break-words">
      <p className="break-all text-sm">{t("Note ID")}: {row.entityId}</p>
      <OfflineConflictControls scope={scope} row={row} onResolved={onResolved}/>
    </article>)}
  </section>
}

/** Avoid unmounting a dirty editor when switching notes or layers. */
function OfflineLayerView({record,scope,rootId,holdText,onTextHold}:{holdText:boolean;onTextHold:(held:boolean)=>void;record:JazzBoardReplicaRecord;scope:ReplicaScope;rootId:string|null}) {
  const {t}=useCopy()
  const session = useMarkdownSession()
  const [opened,setOpened]=useState<string|null>(session?.restore?.parentId === rootId ? session.restore.noteId : null)
  const journal=useOfflineMarkdown(scope,navigator.onLine)
  const entries=journal.entries,onSaved=journal.onSaved
  const layer=offlineLayer(record,rootId)
  if(!sameOfflineIdentity(scope,readOfflineIdentity()))return null
  if(!layer)return <><p role="alert">{t("This folder is not in the downloaded copy.")}</p><OfflineConflictList scope={scope} entries={entries} onResolved={journal.onResolved}/></>
  return <>
    {entries !== null && allowsLocalDrafts(record, navigator.onLine) && <p className="text-sm text-muted-foreground">{t("Depending on the note, you can edit its text, title, position or size. You can’t move notes between folders offline.")}</p>}
    <nav aria-label={t("Board layers")} className="flex flex-wrap gap-3 text-sm">
      <Link disabled={holdText} to="/offline/$id" params={{id:record.boardId}} search={{root_id:undefined}} className="underline">{t("Board root")}</Link>
      {rootId&&layer.sheetPages&&layer.parentId!==null&&<Link disabled={holdText} to="/offline/$id" params={{id:record.boardId}} search={{root_id:layer.parentId}} className="underline">{t("Parent Sheet")}</Link>}
      {rootId&&!layer.sheetPages&&<Link disabled={holdText} to="/offline/$id" params={{id:record.boardId}} search={{root_id:layer.parentId??undefined}} className="underline">{t("Parent folder")}</Link>}
    </nav>
    <h2 className="text-xl font-medium">{layer.title}</h2>
    {journal.synced&&<p role="status">{t("Draft synced — refresh offline copy")}</p>}
    {!layer.sheetPages&&<OfflineCanvasPreview graph={layer.graph} record={record} scope={scope} entries={entries}/>}
    <div aria-label={t("Downloaded board contents")} className="grid gap-3 sm:grid-cols-2">
      {layer.nodes.map(node=>{
        const id=String(node.id),title=offlineNodeTitle(node)
        const textEntries=(entries??[]).filter(row=>row.entityId===id).sort((a,b)=>a.expectedVersion-b.expectedVersion)
        const titleEntry=[...textEntries].reverse().find(row=>"label_markdown" in row.patch)
        const bodyEntry=textEntries.some(row=>"content_markdown" in row.patch&&"label_markdown" in row.patch)
          ? [...textEntries].reverse().find(row=>"content_markdown" in row.patch) : undefined
        return <article key={id} data-entity-id={id} className="rounded-lg border bg-card p-3 break-words">
          {offlineNodeKind(node)==="folder"?
            <Link disabled={holdText} to="/offline/$id" params={{id:record.boardId}} search={{root_id:id}} className="font-medium underline" aria-label={t("Open folder")+" "+title}>{title}</Link>:
            <>
              <Button disabled={holdText} variant="link" className="h-auto p-0 text-left whitespace-normal" aria-label={t("Open note")+" "+title}
                aria-expanded={opened===id} onClick={()=>setOpened(opened===id?null:id)}>{title}</Button>
              {offlineSheetPages(record.snapshot,id).length>0&&<Link disabled={holdText} to="/offline/$id" params={{id:record.boardId}} search={{root_id:id}} className="block text-sm underline" aria-label={t("Open Sheet pages")+" "+title}>{t("Open Sheet pages")}</Link>}
              {titleEntry&&"label_markdown" in titleEntry.patch&&<div className="mt-1 text-sm">
                <p className="whitespace-pre-wrap select-text">{t("Rename")}: <span>{titleEntry.patch.label_markdown}</span></p>
                {bodyEntry&&"content_markdown" in bodyEntry.patch&&<div><p>{t("Offline Markdown draft")}</p><p className="whitespace-pre-wrap select-text break-words">{bodyEntry.patch.content_markdown}</p></div>}
              </div>}
              {opened!==id&&textEntries.length>0&&<p className="mt-1 text-sm" role="status">{t(textEntries.some(row=>row.state==="conflict")?"Draft needs attention":"Pending sync")}</p>}
              {opened===id&&<div className="mt-2 whitespace-pre-wrap text-sm" role="region" aria-label={title}>
                <OfflineImages node={node} record={record} scope={scope} title={title}/>
                <OfflineMarkdownNote entity={record.snapshot.entities.find(candidate=>candidate.id===id)!} record={record} scope={scope} online={navigator.onLine} entries={entries} onSaved={onSaved} onTextHold={onTextHold}/>
                <p className="mt-2 break-all text-xs text-muted-foreground">{t("Note ID")}: {id}</p>
              </div>}
            </>}
        </article>
      })}
    </div>
    {!layer.nodes.length&&<p className="text-sm text-muted-foreground">{t("This layer is empty.")}</p>}
    <OfflineConflictList scope={scope} entries={entries} onResolved={journal.onResolved}/>
  </>
}

function OfflineDraftRecovery({scope}:{scope:ReplicaScope}) {
  const {t}=useCopy()
  const {entries,onResolved}=useOfflineMarkdown(scope,navigator.onLine)
  if(!sameOfflineIdentity(scope,readOfflineIdentity())||!entries?.length)return null
  return <section aria-label={t("Recoverable offline drafts")} className="grid gap-3">
    <h2 className="text-lg font-medium">{t("Recoverable offline drafts")}</h2>
    {entries.map(row=><article key={row.id} className="rounded-md border p-3 break-words">
      {"label_markdown" in row.patch&&"content_markdown" in row.patch&&<p className="whitespace-pre-wrap select-text">{t("Rename")}: <span>{row.patch.label_markdown}</span></p>}
      <p className="whitespace-pre-wrap select-text">{"content_markdown" in row.patch?row.patch.content_markdown:"label_markdown" in row.patch?row.patch.label_markdown:"size" in row.patch?t("Draft size: {{width}}, {{height}}",{width:String(row.patch.size.width),height:String(row.patch.size.height)}):t("Draft position: {{x}}, {{y}}",{x:String(row.patch.position.x),y:String(row.patch.position.y)})}</p>
      <p role="status">{t(row.state==="conflict"?"Draft needs attention":"Pending sync")}</p>
      <p>{t("Note ID")}: {row.entityId}</p>
      {(reviewableConflict(row,entries)||row.sheetParentId!==undefined&&row.state==="conflict"&&entries.filter(candidate=>candidate.entityId===row.entityId).length===1)&&<OfflineConflictControls key={JSON.stringify([scope.subjectId,row.id])} scope={scope} row={row} onResolved={onResolved}/>}
      {(()=>{const pair=reviewableChain(scope,row,entries);return pair?
        <OfflineConflictControls key={JSON.stringify(pair.map(entry=>[entry.id,entry.state]))} scope={scope} row={row} chain={pair} onResolved={onResolved}/>:null})()}
      {(()=>{const suffix=reviewableMixed(scope,row,entries);return suffix?
        <OfflineConflictControls key={JSON.stringify(suffix.map(entry=>[entry.id,entry.state]))} scope={scope} row={row} mixed={suffix} onResolved={onResolved}/>:null})()}
    </article>)}
  </section>
}

/** Downloaded-board reader; leave explicit text saves to the active editor. */
export function JazzOfflineReader() {
  const [holdText,setHoldText]=useState(false)
  const {t}=useCopy()
  const {id}=useParams({strict:false}) as {id?:string}
  const {root_id:rootId}=useSearch({strict:false}) as {root_id?:string}
  const state=useDownloadedBoards(id??null)
  const record=state?.rows[0]
  const visibleRecord=record&&state?.identity&&sameOfflineIdentity(record,state.identity)&&sameOfflineIdentity(state.identity,readOfflineIdentity())?record:undefined
  const localDrafts = id && visibleRecord && allowsLocalDrafts(visibleRecord, navigator.onLine)
  return <MarkdownSession.Provider key={state?.editEpoch} value={state}><main className="absolute inset-0 overflow-y-auto">
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-8">
      <nav className="flex flex-wrap gap-4 text-sm">
        <Link disabled={holdText} to="/offline" className="underline">{t("Downloaded boards")}</Link>
        <Link disabled={holdText} to="/boards" className="underline">{t("Online boards")}</Link>
      </nav>
      <h1 className="text-2xl font-semibold">{id&&visibleRecord?visibleRecord.title:t("Downloaded boards")}</h1>
      <p role="status" className="text-sm text-muted-foreground">{t(localDrafts?"Offline copy — local drafts only":"Offline copy — read only")}. {t("This is a saved snapshot, not a live board.")}</p>
      {!state?<p role="status">{t("Loading…")}</p>:state.error?<p role="alert">{t("Could not verify access to downloaded boards.")}</p>:
        id?visibleRecord?<><p className="text-sm text-muted-foreground">{t("Last downloaded")}: {new Date(visibleRecord.downloadedAt).toLocaleString()}</p>
          <OfflineLayerView holdText={holdText} onTextHold={setHoldText} key={JSON.stringify([visibleRecord.id,rootId??null,visibleRecord.downloadedAt])} record={visibleRecord} scope={{subjectId:visibleRecord.subjectId,accountId:visibleRecord.accountId,boardId:visibleRecord.boardId}} rootId={rootId??null}/></>:
          <><p role="alert">{t("This board is not available offline.")}</p>{state.identity&&sameOfflineIdentity(state.identity,readOfflineIdentity())&&<OfflineDraftRecovery scope={{...state.identity,boardId:id}}/>}</>:
          <div className="flex flex-col gap-2">
            {state.rows.map(row=><Link key={row.id} to="/offline/$id" params={{id:row.boardId}} search={{root_id:undefined}}
              className="rounded-md border p-3 font-medium">{row.title}</Link>)}
            {!state.rows.length&&<p>{t("No downloaded boards for this account.")}</p>}
          </div>}
    </div>
  </main></MarkdownSession.Provider>
}
