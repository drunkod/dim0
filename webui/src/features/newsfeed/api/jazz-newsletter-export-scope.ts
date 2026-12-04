import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {currentJazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {listGlobalAttachmentBoards} from "@/features/agent/jazz/jazz-global-attachment"
import {globalBoardWritable} from "@/features/agent/jazz/jazz-global-board-tools"
import {readJazzNewsletter,type JazzNewsletter} from "../api/jazz-newsletters"

export type NewsletterExportContext={identity:JazzIdentity;issue:JazzNewsletter;boardId:string;active:()=>boolean}
export async function verifyNewsletterAccount(identity:JazzIdentity,active:()=>boolean){
  if(!active())throw Error("Newsletter context changed")
  const actual=await currentJazzIdentity()
  if(!active()||!actual||actual.id!==identity.id||actual.accountId!==identity.accountId)throw Error("Newsletter context changed")
}
export async function newsletterDestinations(identity:JazzIdentity,active:()=>boolean){
  return (await listGlobalAttachmentBoards(()=>verifyNewsletterAccount(identity,active))).filter(board=>globalBoardWritable(board.role))
}
export async function verifyNewsletterExport(input:NewsletterExportContext){
  const {identity,issue,boardId,active}=input
  await verifyNewsletterAccount(identity,active)
  const current=await readJazzNewsletter(identity,issue.subscriptionId,issue.id)
  if(current.status!=="ready"||current.version!==issue.version||current.content?.markdown!==issue.content?.markdown)throw Error("Newsletter context changed")
  if(!(await newsletterDestinations(identity,active)).some(board=>board.board_id===boardId))throw Error("Board unavailable")
  await verifyNewsletterAccount(identity,active)
}
export const newsletterExportKey=(input:NewsletterExportContext,kind:"Notify"|"Mapify")=>
  "jazz-newsletter-export:v1:"+JSON.stringify([input.identity.id,input.identity.accountId,input.issue.subscriptionId,input.issue.id,input.issue.version,input.boardId,kind])
