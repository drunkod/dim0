import type { BoardContent } from "@/features/board/model"
import { assertAdoptionSnapshotSize, jazzAdoptionPayload, validateProtectedAdoptionTail, type JazzAdoptionCommand, type JazzAdoptionReconcileCommand } from "../../jazz/jazz-board-adoption"

export type LocalMoveJournal = {
  initial:JazzAdoptionCommand
  acknowledgedSeq:number
  baseline:JazzAdoptionReconcileCommand["previous"]
  pending?:unknown
}
export type LocalNoteMovePlan = {
  boardId:string
  sourceId:string
  destinationId:string
  noteId:string
  noteTitle:string
  destinationTitle:string
  destinationPath?:string[]
  seq:number
  fingerprint:string
}
const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):
  value!==null&&typeof value==="object"?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,canonical(v)])):value
const fingerprint=(value:unknown)=>JSON.stringify(canonical(value))
const fail=()=>new Error("This note cannot be moved in the supported local folder layout.")
const label=(row:JazzAdoptionCommand["entities"][number])=>{
  const value=(row.payload.label as {markdown?:unknown}|undefined)?.markdown
  return typeof value==="string"&&value.trim()?value:""
}
type AdoptionRow=JazzAdoptionCommand["entities"][number]
const folder=(row:AdoptionRow)=>row.kind==="node"&&row.payload.type==="note"&&
  (row.payload.style as {type?:unknown}|undefined)?.type==="folder"
function moveDestinations(rows:AdoptionRow[],sourceId:string):AdoptionRow[]{
  const folders=rows.filter(folder),source=folders.find(row=>row.payload.id===sourceId)
  if(!source)throw fail()
  // maxDepth=2: root folders retain the existing selection, while a
  // nested source can select only siblings under its existing root.
  return folders.filter(row=>row.payload.id!==sourceId&&
    (row.payload.parentId??null)===(source.payload.parentId??null))
}
/** Deliberately bounded by the shared structural reconciliation.
 * A local move must not make an already frozen promotion unrecoverable. */
export function planLocalNoteMove(content:BoardContent,boardId:string,sourceId:string,noteId:string,seq:number,journal?:LocalMoveJournal,destinationId?:string):LocalNoteMovePlan {
  if(!boardId||!sourceId||!noteId||!Number.isSafeInteger(seq)||seq<0||seq>=Number.MAX_SAFE_INTEGER||
    content.edges.length||content.groups.length||content.frameOrder?.length||content.nodes.length<3||content.nodes.length>500)throw fail()
  const original=jazzAdoptionPayload(content,boardId)
  const alternatives=moveDestinations(original,sourceId)
  const destination=destinationId===undefined?(alternatives.length===1?alternatives[0]:undefined):
    alternatives.find(row=>row.payload.id===destinationId)
  if(!destination)throw fail()
  const targetId=String(destination.payload.id),note=original.find(row=>row.payload.id===noteId)
  if(!note||note.payload.parentId!==sourceId||!targetId||targetId===noteId)throw fail()
  const moved={...content,nodes:content.nodes.map(node=>String(node.id)===noteId?
    {...node,data:{...node.data,parentId:targetId}}:node)} as BoardContent
  const desired=jazzAdoptionPayload(moved,boardId)
  const initial:JazzAdoptionCommand={boardId,actorId:"local-preview",title:"",requestId:"local-preview",capturedSeq:seq,entities:original}
  const baseline=original.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
  assertAdoptionSnapshotSize(original);assertAdoptionSnapshotSize(desired)
  validateProtectedAdoptionTail(initial,baseline,desired)
  if(journal){
    if(journal.initial.boardId!==boardId||journal.initial.documents!==undefined||journal.initial.images!==undefined||
      journal.initial.image!==undefined||journal.pending!==undefined||!Number.isSafeInteger(journal.acknowledgedSeq)||
      journal.acknowledgedSeq<journal.initial.capturedSeq||journal.acknowledgedSeq>seq)throw fail()
    validateProtectedAdoptionTail(journal.initial,journal.baseline,desired)
  }
  const parent=destination.payload.parentId==null?undefined:original.find(row=>folder(row)&&row.payload.id===destination.payload.parentId)
  return {boardId,sourceId,destinationId:targetId,noteId,seq,noteTitle:label(note),destinationTitle:label(destination),
    ...(parent?{destinationPath:[label(parent),label(destination)]}:{}),
    fingerprint:fingerprint({original,journal:journal??null})}
}

/** All choices are derived from the same immutable snapshot and journal.
 * The caller must commit the selected plan, not recalculate a new preview. */
export function planLocalNoteMoves(content:BoardContent,boardId:string,sourceId:string,noteId:string,seq:number,journal?:LocalMoveJournal):LocalNoteMovePlan[]{
  const destinations=moveDestinations(jazzAdoptionPayload(content,boardId),sourceId)
  const plans:LocalNoteMovePlan[]=[]
  for(const root of destinations){
    try{plans.push(planLocalNoteMove(content,boardId,sourceId,noteId,seq,journal,String(root.payload.id)))}catch{/* ineligible destination */}
  }
  if(!plans.length)throw fail()
  return plans.sort((a,b)=>a.destinationTitle.localeCompare(b.destinationTitle)||a.destinationId.localeCompare(b.destinationId))
}
