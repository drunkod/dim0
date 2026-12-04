import type {JazzChatScope} from "./jazz-chat-history"

type OriginGuard=()=>Promise<void>
export type JazzServiceTurnContext=Readonly<{
  scope:Readonly<JazzChatScope>
  runId:string
  assertActive:()=>void
  assertScope:(expected:JazzChatScope)=>void
  verifyOrigin:()=>Promise<void>
  close:()=>void
}>
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
/** Explicit ephemeral controller-owned correlation. Never read a recovery
 * record here, infer consent from an ID, or store this as a global current turn. */
export function createJazzServiceTurnContext(scope:JazzChatScope,verify:OriginGuard,runId:string=crypto.randomUUID()):JazzServiceTurnContext{
  if(!uuid.test(runId))throw Error("Invalid managed run ID")
  const fixed=Object.freeze({subjectId:scope.subjectId,accountId:scope.accountId,boardId:scope.boardId,conversationId:scope.conversationId})
  let active=true
  const assertActive=()=>{if(!active)throw Error("Service turn ended")}
  const assertScope=(expected:JazzChatScope)=>{
    assertActive()
    if(fixed.subjectId!==expected.subjectId||fixed.accountId!==expected.accountId||fixed.boardId!==expected.boardId||
      fixed.conversationId!==expected.conversationId)throw Error("Service turn origin mismatch")
  }
  return Object.freeze({scope:fixed,runId,assertActive,assertScope,
    verifyOrigin:async()=>{assertActive();await verify();assertActive()},
    close:()=>{active=false}})
}
/** Only call for same-origin relay requests after the existing origin guard.
 * A run ID is accounting correlation, not service permission or idempotency. */
export function jazzServiceRunHeaders(turn:JazzServiceTurnContext|undefined,expectedAccountId?:string):Record<string,string>{
  if(!turn)return {}
  turn.assertActive()
  if(!expectedAccountId||turn.scope.accountId!==expectedAccountId)throw Error("Service turn account mismatch")
  return {"x-run-id":turn.runId,"X-Expected-Account-Id":expectedAccountId}
}
