import {z} from "zod"
import {makeCodeInterpreterTool,managedCodeClient,type CodePost} from "../engine/code-interpreter"
import type {Tool,ToolContext} from "../engine/types"
import type {JazzChatScope} from "./jazz-chat-history"
import {jazzServiceRunHeaders,type JazzServiceTurnContext} from "./jazz-service-turn-context"

type Scope=Pick<JazzChatScope,"boardId"|"accountId">&{subjectId?:string;conversationId?:string;threadId?:string;expectedVersion?:()=>number}
export type JazzCodeCapabilities={managed:boolean;byok:boolean}
export const disabledJazzCodeCapabilities:JazzCodeCapabilities={managed:false,byok:false}
const capabilitySchema=z.object({managed:z.boolean(),byok:z.boolean()}).strict()
export type JazzCodeSettings={enabled:boolean;key:string;rememberKey:boolean;autoAllow:boolean}
export const emptyJazzCodeSettings=():JazzCodeSettings=>({enabled:true,key:"",rememberKey:false,autoAllow:false})
const settingsSchema=z.object({enabled:z.boolean(),key:z.string().max(4096).optional(),rememberKey:z.boolean(),autoAllow:z.boolean()})
export function loadJazzCodeSettings(accountKey:string):JazzCodeSettings{
  try{
    const raw=localStorage.getItem(accountKey+":code")
    const parsed=settingsSchema.safeParse(raw?JSON.parse(raw):null)
    if(parsed.success)return {...parsed.data,key:parsed.data.rememberKey?parsed.data.key??"":""}
  }catch{/* optional device preference */}
  return emptyJazzCodeSettings()
}
export function saveJazzCodeSettings(accountKey:string,settings:JazzCodeSettings):void{
  try{
    localStorage.setItem(accountKey+":code",JSON.stringify({enabled:settings.enabled,rememberKey:settings.rememberKey,
      autoAllow:settings.autoAllow,...(settings.rememberKey?{key:settings.key}:{})}))
  }catch{/* optional device preference */}
}
const codePath=(scope:Scope,kind:"capabilities"|"run"|"authorize")=>{
  const params=new URLSearchParams(scope.boardId==="global"?{scope:"global",expected_account_id:scope.accountId}:{board_id:scope.boardId,expected_account_id:scope.accountId})
  if(scope.boardId==="global"){
    if(kind==="run"){
      const version=scope.expectedVersion?.()
      if(!scope.threadId||typeof version!=="number"||!Number.isSafeInteger(version)||version<1)throw Error("Global code requires an originating conversation")
      params.set("thread_id",scope.threadId);params.set("expected_version",String(version))
    }
  }
  return "/patchboard-private/api/assistant-code/"+kind+"?"+params.toString()
}
export async function discoverJazzCodeCapabilities(scope:Scope):Promise<JazzCodeCapabilities>{
  try{
    const r=await fetch(codePath(scope,"capabilities"),{credentials:"same-origin",cache:"no-store",redirect:"error"})
    if(!r.ok)return disabledJazzCodeCapabilities
    const parsed=capabilitySchema.safeParse(await r.json())
    return parsed.success?parsed.data:disabledJazzCodeCapabilities
  }catch{return disabledJazzCodeCapabilities}
}
export const jazzCodeAvailable=(caps:JazzCodeCapabilities,settings:JazzCodeSettings)=>
  settings.enabled&&(caps.managed||(caps.byok&&!!settings.key.trim()))
const responseSchema=z.object({status:z.enum(["success","error","timeout"]),stdout:z.string().max(20000),stderr:z.string().max(20000),duration_ms:z.number().int().nonnegative()}).strict()

/** Reuses the original tool and response renderer. The native runAgent consent
 * gate is mandatory; managed -> BYOK fallback only for authoritative pre-run 429. */
export function createJazzCodeTools(caps:JazzCodeCapabilities,settings:JazzCodeSettings,scope:Scope,verify:()=>Promise<void>,turn?:JazzServiceTurnContext,portableConsent?:()=>string|undefined):Tool[]{
  if(!jazzCodeAvailable(caps,settings)||(typeof navigator!=="undefined"&&!navigator.onLine))return []
  const key=caps.byok?settings.key.trim():""
  const post:CodePost=async body=>{
    const send=async(withKey:boolean)=>{
      await verify()
      if(turn){
        if(!scope.subjectId)throw Error("Service turn origin mismatch")
        turn.assertScope({subjectId:scope.subjectId,accountId:scope.accountId,
          boardId:scope.boardId,conversationId:scope.boardId==="global"?scope.threadId:scope.conversationId})
        await turn.verifyOrigin()
      }
      const response=await fetch(codePath(scope,"run"),{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/json",...jazzServiceRunHeaders(turn,scope.accountId),...(withKey?{"X-Provider-Key":key}:{}),...(portableConsent?{"X-Portable-Consent":portableConsent()??""}:{})},body:JSON.stringify(body)})
      await verify()
      if(turn)await turn.verifyOrigin()
      return response
    }
    let response=await send(!caps.managed)
    if(response.status===429&&caps.managed&&key)response=await send(true)
    if(!response.ok)throw new Error("Code service request failed ("+response.status+")")
    const parsed=responseSchema.parse(await response.json())
    await verify()
    if(turn)await turn.verifyOrigin()
    return parsed
  }
  const tool=makeCodeInterpreterTool(managedCodeClient({post}))
  return [{...tool,run:async(args:unknown,ctx:ToolContext)=>{
    if(!ctx.confirmTool)return {error:"Confirmation is required before running code."}
    return tool.run(args,ctx)
  }}]
}

/** Request a short-lived, board/account/run-bound ticket only AFTER native Allow once. */
export async function authorizePortableRun(scope:Scope,turn:JazzServiceTurnContext,args:Record<string,unknown>):Promise<string>{
  await turn.verifyOrigin()
  const response=await fetch(codePath(scope,"authorize"),{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",...jazzServiceRunHeaders(turn,scope.accountId)},body:JSON.stringify(args)})
  if(!response.ok)throw Error("Fixed analyzer authorization failed ("+response.status+")")
  const result=z.object({ticket:z.string().uuid()}).strict().parse(await response.json())
  await turn.verifyOrigin()
  return result.ticket
}

const localCodePath=(kind:"capabilities"|"run")=>"/patchboard-private/api/assistant-code/"+kind+"?scope=device-local"
const localCapabilitySchema=z.object({provider:z.literal("daytona"),available:z.boolean()}).strict()
const localCodeHeaders=(scope:{subjectId:string;accountId:string})=>({"X-Expected-Account-Id":scope.accountId,"X-Expected-Subject-Id":scope.subjectId})

export async function discoverJazzLocalCode(scope:{subjectId:string;accountId:string}):Promise<boolean>{
  try{
    const response=await fetch(localCodePath("capabilities"),{credentials:"same-origin",cache:"no-store",redirect:"error",headers:localCodeHeaders(scope)})
    return response.ok&&localCapabilitySchema.parse(await response.json()).available
  }catch{return false}
}

/** Same original interpreter tool/renderer, no legacy or personal-key fallback.
 * The verified turn's board and conversation stay entirely on the device. */
export function createJazzLocalCodeTool(turn:JazzServiceTurnContext):Tool{
  const post:CodePost=async body=>{
    await turn.verifyOrigin()
    const response=await fetch(localCodePath("run"),{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json",...localCodeHeaders(turn.scope),...jazzServiceRunHeaders(turn,turn.scope.accountId)},body:JSON.stringify(body)})
    await turn.verifyOrigin()
    if(!response.ok)throw Error("Code service request failed ("+response.status+")")
    const parsed=responseSchema.parse(await response.json())
    await turn.verifyOrigin()
    return parsed
  }
  const tool=makeCodeInterpreterTool(managedCodeClient({post}))
  return {...tool,run:async(args:unknown,ctx:ToolContext)=>{
    if(!ctx.confirmTool)return {error:"Confirmation is required before running code."}
    return tool.run(args,ctx)
  }}
}
