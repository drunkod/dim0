import {z} from "zod"
import {getJazzCanvasEntity,loadJazzCanvas,writeJazzNote,JazzCanvasApiError,type JazzCanvasRecord} from "@/features/board/jazz/jazz-canvas-api"
import {readOfflineNotePosition,readOfflineNoteSize} from "@/features/board/jazz/jazz-offline-markdown"
import {originBeneath} from "@/features/board/harness/agent/beneath-border"
import {newsletterExportKey,verifyNewsletterExport,type NewsletterExportContext} from "./jazz-newsletter-export-scope"

const planSchema=z.object({id:z.string().uuid(),title:z.string().max(120),x:z.number().finite(),y:z.number().finite(),parent_id:z.null()}).strict()
type Plan=z.infer<typeof planSchema>
const markdown=(value:unknown)=>value&&typeof value==="object"&&"markdown" in value&&typeof value.markdown==="string"?value.markdown:""
const matches=(row:JazzCanvasRecord|null,boardId:string,plan:Plan,article:string)=>{
  const p=row?.payload,style=p?.style
  return !!row&&row.id===plan.id&&row.boardId===boardId&&row.kind==="node"&&row.version===1&&p?.type==="note"&&
    p.id===plan.id&&p.graphUid===boardId&&(p.parentId??null)===null&&markdown(p.label)===plan.title&&markdown(p.content)===article&&
    !!style&&typeof style==="object"&&"type" in style&&style.type==="sheet"
}
export const newsletterNoteLimit=16000
/** Exact displayed Markdown, no model. An unknown write is only reconciled
 * by readback of its original ID, never blindly retried or resurrected. */
export async function saveNewsletterNote(input:NewsletterExportContext){
  const article=input.issue.content?.markdown??"",{identity,boardId}=input
  if(!article.trim()||article.length>newsletterNoteLimit)throw Error("Newsletter exceeds the supported note size")
  const verify=()=>verifyNewsletterExport(input)
  await verify()
  const key=newsletterExportKey(input,"Notify"),stored=sessionStorage.getItem(key)
  let plan:Plan,record:JazzCanvasRecord|null=null
  if(stored){
    plan=planSchema.parse(JSON.parse(stored))
    record=await getJazzCanvasEntity(boardId,plan.id,identity.accountId)
    await verify()
    if(!matches(record,boardId,plan,article))throw Error("Note creation not confirmed")
  }else{
    const snapshot=await loadJazzCanvas(boardId,identity.accountId)
    await verify()
    if(snapshot.board_id!==boardId)throw Error("Board unavailable")
    const boxes=snapshot.entities.flatMap(row=>{
      if(row.kind!=="node"||row.boardId!==boardId||row.payload.parentId!=null||row.payload.sheetParentId!=null)return []
      const position=readOfflineNotePosition(row.payload),size=readOfflineNoteSize(row.payload)
      return position?[{...position,h:size?.height??0}]:[]
    })
    plan=planSchema.parse({id:crypto.randomUUID(),title:article.trim().split("\n")[0].replace(/^#+\s*/,"").slice(0,120),...originBeneath(boxes),parent_id:null})
    // Persist before the request. If the response is lost, the next click
    // will only reconcile this ID, including after reload.
    sessionStorage.setItem(key,JSON.stringify(plan))
    try{record=await writeJazzNote(boardId,{...plan,markdown:article,note_type:"sheet"},identity.accountId)}
    catch(error){
      await verify()
      record=await getJazzCanvasEntity(boardId,plan.id,identity.accountId)
      if(!record&&error instanceof JazzCanvasApiError&&[400,403,404].includes(error.status))sessionStorage.removeItem(key)
      if(!record)throw error
    }
    await verify()
    if(!matches(record,boardId,plan,article))throw Error("Note creation not confirmed")
  }
  const pending=sessionStorage.getItem(key)
  if(!pending||planSchema.parse(JSON.parse(pending)).id!==plan.id)throw Error("Pending note changed")
  sessionStorage.removeItem(key)
  return {id:plan.id,confirmed:!!stored}
}
