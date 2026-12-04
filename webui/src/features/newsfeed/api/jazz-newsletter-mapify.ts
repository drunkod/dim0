import {runJazzAnswerTransform,hasPendingJazzDiagram} from "@/features/agent/jazz/jazz-answer-transform"
import {loadJazzModelSettings,resolveJazzModel} from "@/features/agent/jazz/jazz-model-config"
import {createBoardStore} from "@/features/board/harness/store/create-board-store"
import {newsletterExportKey,verifyNewsletterExport,type NewsletterExportContext} from "./jazz-newsletter-export-scope"

export function newsletterMapifyAvailable(input:NewsletterExportContext){
  return hasPendingJazzDiagram(newsletterExportKey(input,"Mapify"))||!!resolveJazzModel(loadJazzModelSettings({subjectId:input.identity.id,accountId:input.identity.accountId}))
}
/** The shared transform has only a diagram-planning tool; server controls
 * actual layout and the selected board. No mounted board store is reused. */
export async function mapifyNewsletter(input:NewsletterExportContext){
  const article=input.issue.content?.markdown??""
  if(!article.trim())throw Error("Empty newsletter")
  const verify=()=>verifyNewsletterExport(input),pendingKey=newsletterExportKey(input,"Mapify")
  await verify()
  const retry=hasPendingJazzDiagram(pendingKey)
  const llm=retry?undefined:resolveJazzModel(loadJazzModelSettings({subjectId:input.identity.id,accountId:input.identity.accountId}))??undefined
  if(!retry&&!llm)throw Error("Newsletter mapify model unavailable")
  const ids:string[]=[]
  const result=await runJazzAnswerTransform({kind:"Mapify",answer:article,boardId:input.boardId,rootId:null,store:createBoardStore(),
    llm,verify,pendingKey,expectedAccountId:input.identity.accountId,onCreated:id=>ids.push(id)})
  if(result.status!=="created"&&result.status!=="confirmed")throw Error("Newsletter mapify not confirmed")
  return {ids,status:result.status}
}
