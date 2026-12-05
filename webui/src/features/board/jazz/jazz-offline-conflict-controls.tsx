import { useEffect,useRef,useState } from "react"
import { Button } from "@/components/ui/button"
import { useCopy } from "@/i18n"
import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import type { ReplicaScope } from "./jazz-offline-replica"
import { readOfflineIdentity,sameOfflineIdentity } from "./jazz-offline-identity"
import { reviewOfflineTextConflict,resolveOfflineTextConflict,type OfflineTextConflictReview,
  reviewOfflineGeometryConflict,resolveOfflineGeometryConflict,type OfflineGeometryConflictReview } from "./jazz-offline-conflicts"
import { validConflictGeometryPatch } from "./jazz-note-outbox"

type Review={kind:"text";value:OfflineTextConflictReview}|{kind:"geometry";value:OfflineGeometryConflictReview}

export function OfflineConflictControls({scope,row,onResolved}:{scope:ReplicaScope;row:JazzNoteOutboxRecord;
  onResolved:(oldId:string,next:JazzNoteOutboxRecord|null)=>void}){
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
          await resolveOfflineTextConflict(scope,review.value,decision,guard)
        if(guard()){setReview(null);onResolved(row.id,replacement)}
      }else{
        const result:Review=validConflictGeometryPatch(row.patch)?
          {kind:"geometry",value:await reviewOfflineGeometryConflict(scope,row,guard)}:
          {kind:"text",value:await reviewOfflineTextConflict(scope,row,guard)}
        if(guard())setReview(result)
      }
    }catch{if(guard()){setReview(null);setFailed(true)}}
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
        <div className="min-w-0 rounded border p-2">
          <h3 className="font-medium">{t("Proposed draft")}</h3>
          {review.kind==="text"?<>
            <p className="text-xs text-muted-foreground">{t("Unchanged fields use current Jazz values.")}</p>
            <p className="font-medium text-sm">{t("Title")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{review.value.proposed.title}</p>
            <p className="font-medium text-sm">{t("Body")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{review.value.proposed.body}</p>
          </>:<p className="whitespace-pre-wrap select-text break-words">{geometry(review.value.proposed)}</p>}
        </div>
        <div className="min-w-0 rounded border p-2">
          <h3 className="font-medium">{t("Current Jazz version {{version}}",{version:review.value.current.version})}</h3>
          {review.kind==="text"?<>
            <p className="font-medium text-sm">{t("Title")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{review.value.current.title}</p>
            <p className="font-medium text-sm">{t("Body")}</p>
            <p className="whitespace-pre-wrap select-text break-words">{review.value.current.body}</p>
          </>:<p className="whitespace-pre-wrap select-text break-words">{geometry(review.value.current)}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy||!review.value.canApply} onClick={()=>void action("apply-draft")}>{t("Apply draft")}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void action("keep-current")}>{t("Keep current")}</Button>
        <Button variant="ghost" disabled={busy} onClick={()=>{setReview(null);setFailed(false)}}>{t("Cancel")}</Button>
      </div>
    </div>}
    {failed&&<p role="alert">{t("Conflict review unavailable or changed. Your draft is retained. Review again.")}</p>}
  </div>
}
