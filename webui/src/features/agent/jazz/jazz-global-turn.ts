import type { ChatMessage } from "../types/chat"
import type { LlmClient, LlmMessage, LlmTurn } from "../engine/types"
import { toLlmHistory } from "../local/chat-history"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { jazzMessage, type JazzChatScope } from "./jazz-chat-history"
import { listJazzAssistantThreads, readScopedJazzThread, sendJournaledJazzCommand, jazzThreadMessagesToWire } from "./jazz-assistant-thread-api"
import { listPendingJazzCommands } from "./jazz-thread-command-journal"

export type GlobalThread = Awaited<ReturnType<typeof listJazzAssistantThreads>>["threads"][number]
export async function verifyGlobalScope(scope: JazzChatScope) {
  const identity = await currentJazzIdentity()
  if(scope.boardId!=="global" || !identity || identity.id!==scope.subjectId || identity.accountId!==scope.accountId)throw Error("Account changed")
}
export async function listGlobalThreads(scope: JazzChatScope): Promise<GlobalThread[]> {
  const rows: GlobalThread[]=[]
  let offset=0
  for(;;){
    await verifyGlobalScope(scope)
    const page=await listJazzAssistantThreads("global",offset)
    await verifyGlobalScope(scope)
    rows.push(...page.threads)
    if(page.nextOffset===null)return rows
    if(page.nextOffset<=offset)throw Error("Invalid assistant threads response")
    offset=page.nextOffset
  }
}
export async function recoverGlobalThreads(scope: JazzChatScope) {
  await verifyGlobalScope(scope)
  for(const entry of await listPendingJazzCommands(scope))await sendJournaledJazzCommand(scope,entry.command,entry)
}
export async function createGlobalThread(scope: JazzChatScope,label: string) {
  await verifyGlobalScope(scope)
  const threadId=crypto.randomUUID()
  const result=await sendJournaledJazzCommand(scope,{threadId,scopeKey:"global",requestId:crypto.randomUUID(),change:{kind:"create",label:label.slice(0,120)}})
  return result.thread
}
/** Global messages deliberately have no board store, selection, tools or board memory. */
export function globalModelMessages(prior: ChatMessage[],question:string): LlmMessage[] {
  return [{role:"system",content:"You are the SashAI assistant. Help the user with their question. This is a private global conversation, not a board. Do not claim to read or change a board. Match the user's language."},...toLlmHistory(prior),{role:"user",content:question}]
}
export async function runGlobalTurn(scope: JazzChatScope,threadId:string,question:string,llm:LlmClient,onUpdate:(text:string)=>void,onSaved:()=>void) {
  await verifyGlobalScope(scope)
  const prior=await readScopedJazzThread(scope,threadId)
  const user=jazzMessage({...scope,conversationId:threadId},"user",question)
  const saved=await sendJournaledJazzCommand(scope,{threadId,scopeKey:"global",expectedVersion:prior.thread.version,requestId:crypto.randomUUID(),change:{kind:"merge",messages:jazzThreadMessagesToWire([user],threadId)}})
  onSaved()
  await verifyGlobalScope(scope)
  const messages=globalModelMessages(prior.messages,question)
  let final:LlmTurn|undefined
  if(llm.completeStream){
    let text=""
    for await(const event of llm.completeStream(messages,[])){
      if(event.kind==="delta"){text+=event.text;onUpdate(text)}
      if(event.kind==="final")final=event.turn
    }
  }else final=await llm.complete(messages,[])
  if(final?.kind!=="text"||!final.text.trim())throw Error("Turn ended without a final answer")
  await verifyGlobalScope(scope)
  const assistant=jazzMessage({...scope,conversationId:threadId},"assistant",final.text)
  await sendJournaledJazzCommand(scope,{threadId,scopeKey:"global",expectedVersion:saved.thread.version,requestId:crypto.randomUUID(),change:{kind:"merge",messages:jazzThreadMessagesToWire([assistant],threadId)}})
  onSaved()
}
