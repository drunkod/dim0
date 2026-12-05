import {runJazzAnswerTransform,hasPendingJazzDiagram} from "@/features/agent/jazz/jazz-answer-transform"
import {jazzModelAvailable,loadJazzModelSettings,resolveJazzModel} from "@/features/agent/jazz/jazz-model-config"
import {discoverJazzManagedModels,disabledJazzManagedModels,type JazzManagedModelCapabilities} from "@/features/agent/jazz/jazz-managed-model"
import {createBoardStore} from "@/features/board/harness/store/create-board-store"
import {newsletterExportKey,verifyNewsletterExport,type NewsletterExportContext} from "./jazz-newsletter-export-scope"

const modelScope=(input:NewsletterExportContext)=>({subjectId:input.identity.id,accountId:input.identity.accountId})
export function newsletterMapifyAvailable(input:NewsletterExportContext,caps:JazzManagedModelCapabilities=disabledJazzManagedModels){
  return hasPendingJazzDiagram(newsletterExportKey(input,"Mapify"))||jazzModelAvailable(loadJazzModelSettings(modelScope(input)),caps)
}
export function newsletterMapifyUnavailableMessage(input:NewsletterExportContext){
  return loadJazzModelSettings(modelScope(input)).managedModel!==undefined
    ?"Mapify requires an available managed model."
    :"Mapify requires a configured model with a remembered provider key on this device."
}
/** The shared transform has only a diagram-planning tool; server controls
 * actual layout and the selected board. No mounted board store is reused. */
export async function mapifyNewsletter(input:NewsletterExportContext){
  const article=input.issue.content?.markdown??""
  if(!article.trim())throw Error("Empty newsletter")
  const verify=()=>verifyNewsletterExport(input),pendingKey=newsletterExportKey(input,"Mapify")
  await verify()
  const retry=hasPendingJazzDiagram(pendingKey)
  const scope=modelScope(input)
  // Pending receipt replay must not discover or invoke a model.
  const settings=retry?undefined:loadJazzModelSettings(scope)
  const capabilities=settings?.managedModel!==undefined?await discoverJazzManagedModels(scope,verify):disabledJazzManagedModels
  const llm=settings?resolveJazzModel(settings,{scope,capabilities,verify})??undefined:undefined
  if(!retry&&!llm)throw Error("Newsletter mapify model unavailable")
  const ids:string[]=[]
  const result=await runJazzAnswerTransform({kind:"Mapify",answer:article,boardId:input.boardId,rootId:null,store:createBoardStore(),
    llm,verify,pendingKey,expectedAccountId:input.identity.accountId,onCreated:id=>ids.push(id)})
  if(result.status!=="created"&&result.status!=="confirmed")throw Error("Newsletter mapify not confirmed")
  return {ids,status:result.status}
}
