import { useEffect,useRef,useState } from "react"
import { Button } from "@/components/ui/button"
import { useCopy } from "@/i18n"
import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import type { ReplicaScope } from "./jazz-offline-replica"
import { readOfflineIdentity,sameOfflineIdentity } from "./jazz-offline-identity"
import { reviewOfflineTextConflict,resolveOfflineTextConflict,type OfflineTextConflictReview,
  reviewOfflineTextConflictChain,resolveOfflineTextConflictChain,type OfflineTextConflictChainReview,
  reviewOfflineGeometryConflict,resolveOfflineGeometryConflict,type OfflineGeometryConflictReview,
  reviewOfflineMixedConflict,resolveOfflineMixedConflict,type OfflineMixedConflictReview } from "./jazz-offline-conflicts"
import { sameOfflineSheetAncestry } from "./jazz-offline-sheet-page"
import { validConflictGeometryPatch,type TitleConflictChain } from "./jazz-note-outbox"

type Review={kind:"text";value:OfflineTextConflictReview}|{kind:"geometry";value:OfflineGeometryConflictReview}|{kind:"chain";value:OfflineTextConflictChainReview}|{kind:"mixed";value:OfflineMixedConflictReview}

export function OfflineConflictControls({scope,row,chain,mixed,onResolved}:{scope:ReplicaScope;row:JazzNoteOutboxRecord;chain?:TitleConflictChain;mixed?:JazzNoteOutboxRecord[];
  onResolved:(oldId:string|string[],next:JazzNoteOutboxRecord|JazzNoteOutboxRecord[]|null)=>void}){
  const {t}=useCopy()
  const [review,setReview]=useState<Review|null>(null)
  const [busy,setBusy]=useState(false)
  const [failed,setFailed]=useState(false)
  const alive=useRef(false),working=useRef(false)
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
  const guard=()=>alive.current&&navigator.onLine&&sameOfflineIdentity(scope,readOfflineIdentity())
  const action=async(decision?:"keep-current"|"apply-draft")=>{
    if(working.current||!guard()||decision&&!review)return
    working.current=true;setBusy(true);setFailed(false)
    try{
      if(decision&&review){
        const replacement=review.kind==="geometry"?await resolveOfflineGeometryConflict(scope,review.value,decision,guard):
          review.kind==="chain"?await resolveOfflineTextConflictChain(scope,review.value,decision,guard):
          review.kind==="mixed"?await resolveOfflineMixedConflict(scope,review.value,decision,guard):
          await resolveOfflineTextConflict(scope,review.value,decision,guard)
        if(guard()){setReview(null);onResolved(review.kind==="chain"||review.kind==="mixed"?review.value.entries.map(entry=>entry.id):row.id,replacement)}
      }else{
        const result:Review=mixed?{kind:"mixed",value:await reviewOfflineMixedConflict(scope,mixed,guard)}:chain?{kind:"chain",value:await reviewOfflineTextConflictChain(scope,chain,guard)}:
          validConflictGeometryPatch(row.patch)?
          {kind:"geometry",value:await reviewOfflineGeometryConflict(scope,row,guard)}:
          {kind:"text",value:await reviewOfflineTextConflict(scope,row,guard)}
        if(guard())setReview(result)
      }
    }catch{if(guard()){if(review?.kind!=="mixed")setReview(null);setFailed(true)}}
    finally{working.current=false;if(alive.current)setBusy(false)}
  }
  const geometry=(value:OfflineGeometryConflictReview["proposed"])=>value.kind==="position"
    ?t("Position: {{x}}, {{y}}",{x:String(value.x),y:String(value.y)})
    :t("Size: {{width}}, {{height}}",{width:String(value.width),height:String(value.height)})
  if(!sameOfflineIdentity(scope,readOfflineIdentity()))return null
  return <div className="grid gap-2">
    {!review&&<Button variant="outline" disabled={busy||!navigator.onLine} onClick={()=>void action()}>{t("Review conflict")}</Button>}
    {review&&navigator.onLine&&<div role="region" aria-label={t("Review conflict")} className="grid gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="min-w-0 rounded border p-2" role="region" aria-label={t("Proposed draft")}>
          <h3 className="font-medium">{t("Proposed draft")}</h3>
          {review.kind!=="geometry"?<>
            <p className="text-xs text-muted-foreground">{t(review.kind==="chain"||review.kind==="mixed"?"Saved edits are applied in order. Unchanged fields retain preceding values.":"Unchanged fields use current Jazz values.")}</p>
            <p className="font-medium text-sm">{t("Title")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{review.value.proposed.title}</p>
            <p className="font-medium text-sm">{t("Body")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{review.value.proposed.body}</p>
            {review.kind==="mixed"&&<>
            {review.value.proposed.position&&<p>{geometry({kind:"position",...review.value.proposed.position})}</p>}
            {review.value.proposed.size&&<p>{geometry({kind:"size",...review.value.proposed.size})}</p>}
            </>}
          </>:<p className="whitespace-pre-wrap select-text break-words">{geometry(review.value.proposed)}</p>}
        </div>
        <div className="min-w-0 rounded border p-2" role="region" aria-label={t("Current Jazz version {{version}}",{version:review.value.current.version})}>
          <h3 className="font-medium">{t("Current Jazz version {{version}}",{version:review.value.current.version})}</h3>
          {review.kind!=="geometry"?<>
            <p className="font-medium text-sm">{t("Title")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{review.value.current.title}</p>
            <p className="font-medium text-sm">{t("Body")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{review.value.current.body}</p>
            {review.kind==="mixed"&&<>
            {review.value.current.position&&<p>{geometry({kind:"position",...review.value.current.position})}</p>}
            {review.value.current.size&&<p>{geometry({kind:"size",...review.value.current.size})}</p>}
            </>}
          </>:<p className="whitespace-pre-wrap select-text break-words">{geometry(review.value.current)}</p>}
        </div>
      </div>
      {(review.kind==="chain"||review.kind==="mixed")&&<div className="grid gap-2 sm:grid-cols-2">
        {review.value.entries.map((entry,index)=>{
          const label=t(index===0?"First saved draft":index===1?"Second saved draft":"Saved draft {{number}}",{number:index+1})
          return <div key={entry.id} className="min-w-0 rounded border p-2" role="region" aria-label={label}>
          <h3 className="font-medium">{label}</h3>
          {"label_markdown" in entry.patch&&<>
            <p className="font-medium text-sm">{t("Title")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{entry.patch.label_markdown}</p>
          </>}
          {"position" in entry.patch?<p>{geometry({kind:"position",...entry.patch.position})}</p>:"size" in entry.patch?<p>{geometry({kind:"size",...entry.patch.size})}</p>:<>
            <p className="font-medium text-sm">{t("Body")}</p>
            {"content_markdown" in entry.patch?<p className="whitespace-pre-wrap select-text break-words">{entry.patch.content_markdown}</p>:
              <p className="text-sm text-muted-foreground">{t("Body unchanged by this save.")}</p>}
          </>}
        </div>})}
      </div>}
      {review.kind==="mixed"&&<p role="status">{t("Pending operations: {{count}}",{count:review.value.entries.length})}</p>}
      {review.kind==="mixed"&&review.value.entries[0].geometryParentId!==undefined&&<>
        <p>{t("Proposed draft")}: {t("Parent folder")} {review.value.entries[0].geometryParentId}</p>
        <p>{t("Current Jazz version {{version}}",{version:review.value.current.version})}: {review.value.current.parentId===null?t("Board root"):t("Parent folder")+" "+review.value.current.parentId}</p>
        {review.value.current.parentId!==review.value.entries[0].geometryParentId&&<p>{t("Folder changed. Apply is unavailable.")}</p>}
      </>}
      {review.kind==="mixed"&&!review.value.canApply&&
        (review.value.entries[0].geometryParentId===undefined||review.value.current.parentId===review.value.entries[0].geometryParentId)&&
        <p>{t("The outcome of this draft is uncertain. Apply is unavailable.")}</p>}
      {review.kind==="text"&&review.value.entry.geometryParentId!==undefined&&<>
        <p>{t("Proposed draft")}: {t("Parent folder")} {review.value.entry.geometryParentId}</p>
        <p>{t("Current Jazz version {{version}}",{version:review.value.current.version})}: {review.value.current.parentId===null?t("Board root"):t("Parent folder")+" "+review.value.current.parentId}</p>
        {review.value.current.parentId!==review.value.entry.geometryParentId?<p>{t("Folder changed. Apply is unavailable.")}</p>:
          review.value.entry.geometryStale!==true&&<p>{t("The outcome of this draft is uncertain. Apply is unavailable.")}</p>}
      </>}
      {review.kind==="text"&&review.value.entry.sheetParentId!==undefined&&<>
        <p>{t("Proposed draft")}: {t("Parent Sheet")} {review.value.entry.sheetParentId}</p>
        <p>{t("Current Jazz version {{version}}",{version:review.value.current.version})}: {review.value.current.sheetParentId===null?t("Sheet relationship unavailable"):t("Parent Sheet")+" "+review.value.current.sheetParentId}</p>
        {(review.value.current.sheetParentId!==review.value.entry.sheetParentId||!sameOfflineSheetAncestry(review.value.current.sheetAncestry,review.value.entry.sheetAncestry))?<p>{t("Sheet changed. Apply is unavailable.")}</p>:
          review.value.entry.sheetStale!==true&&<p>{t("The outcome of this draft is uncertain. Apply is unavailable.")}</p>}
      </>}
      {review.kind==="geometry"&&review.value.entry.geometryParentId!==undefined&&<>
        <p>{t("Proposed draft")}: {t("Parent folder")} {review.value.entry.geometryParentId}</p>
        <p>{t("Current Jazz version {{version}}",{version:review.value.current.version})}: {review.value.current.parentId===null?t("Board root"):t("Parent folder")+" "+review.value.current.parentId}</p>
        {review.value.current.parentId!==review.value.entry.geometryParentId?<p>{t("Folder changed. Apply is unavailable.")}</p>:
          review.value.entry.geometryStale!==true&&<p>{t("The outcome of this draft is uncertain. Apply is unavailable.")}</p>}
      </>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy||!review.value.canApply||failed} onClick={()=>void action("apply-draft")}>{t("Apply draft")}</Button>
        <Button variant="outline" disabled={busy||failed} onClick={()=>void action("keep-current")}>{t("Keep current")}</Button>
        {failed&&review.kind==="mixed"&&<Button variant="outline" disabled={busy} onClick={()=>void action()}>{t("Review conflict")}</Button>}
        <Button variant="ghost" disabled={busy} onClick={()=>{setReview(null);setFailed(false)}}>{t("Cancel")}</Button>
      </div>
    </div>}
    {failed&&<p role="alert">{t("Conflict review unavailable or changed. Your draft is retained. Review again.")}</p>}
  </div>
}
