import {z} from "zod"
import {isTauri} from "@/platform"
import type {CanvasStore} from "@canvas-harness/core"
import {currentJazzIdentity,type JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {offlineIdentityEvent,offlineIdentityKey,readOfflineIdentity,sameOfflineIdentity} from "@/features/board/jazz/jazz-offline-identity"
import {getCanvasStoreRef} from "@/features/board/harness/canvas-store-ref"
import {getBoardPersistenceRef} from "@/features/board/persist/local/board-persistence-ref"
import {useBoardAppStore} from "@/features/board/harness/store/board-app-store"
import {useByokStore} from "../byok/byok-store"
import {resolveParseClient,type ParseResponse} from "../engine/doc-parse"

const path="/patchboard-private/api/assistant-local-document-parser"
const capability=z.object({provider:z.literal("mistral"),available:z.boolean()}).strict()
const resultSchema=z.object({markdown:z.string().max(200000),pages:z.number().int().min(1).max(30),page_markdown:z.array(z.string()).min(1).max(30)}).strict()
  .refine(value=>!!value.markdown.trim()&&value.pages===value.page_markdown.length&&value.markdown===value.page_markdown.join("\n\n"))
const canDiscover=()=>typeof window!=="undefined"&&/^https?:$/.test(window.location.protocol)&&!isTauri()&&navigator.onLine
const actor=(identity:JazzIdentity)=>({subjectId:identity.id,accountId:identity.accountId})
const sameActor=(a:JazzIdentity|null,b:JazzIdentity)=>a?.id===b.id&&a.accountId===b.accountId
const headers=(identity:JazzIdentity)=>({"X-Expected-Account-Id":identity.accountId,"X-Expected-Subject-Id":identity.id})

/** Server configuration for a freshly verified actor, not a saved device key
 * or cached legacy sign-in. No bytes leave the device during discovery. */
export async function discoverDeviceLocalPdf(active:()=>boolean=()=>true):Promise<JazzIdentity|null>{
  const allowed=()=>active()&&canDiscover()
  try{
    if(!allowed())return null
    const identity=await currentJazzIdentity()
    if(!identity||!allowed())return null
    const response=await fetch(path,{credentials:"include",cache:"no-store",redirect:"error",headers:headers(identity)})
    if(!response.ok||!allowed()||!capability.parse(await response.json()).available)return null
    const latest=await currentJazzIdentity()
    return allowed()&&sameActor(latest,identity)?identity:null
  }catch{return null}
}

export type DevicePdfImport={
  parse:(file:File)=>Promise<ParseResponse>
  verify:()=>Promise<void>
  assertCurrent:()=>void
  close:()=>void
}
type ImportOrigin={boardId:string;rootId:string|null;store:CanvasStore;active?:()=>boolean}

/** Freeze the originating local writer at file selection, before any await or
 * replacement confirmation. A changed board/root/identity permanently fences
 * this import, even if the user later returns. This guard is also checked in
 * the existing atomic local commit transaction; it performs no network I/O. */
export async function prepareDevicePdfImport(origin:ImportOrigin):Promise<DevicePdfImport>{
  const {boardId,rootId,store}=origin,persistence=getBoardPersistenceRef(),desktop=isTauri()
  let invalidated=false,closed=false,identity:JazzIdentity|null=null,initialPartition=readOfflineIdentity()
  const scopeCurrent=()=>{const scope=useBoardAppStore.getState()
    return origin.active?.()!==false&&scope.boardId===boardId&&scope.rootId===rootId&&scope.canEdit&&
      getCanvasStoreRef()===store&&getBoardPersistenceRef()===persistence&&persistence?.belongsToBoard(boardId)===true}
  const watch=()=>{if(!scopeCurrent())invalidated=true}
  const unsubscribe=useBoardAppStore.subscribe(watch)
  const changed=()=>{
    if(identity?!sameOfflineIdentity(actor(identity),readOfflineIdentity()):
      initialPartition!==null&&!sameOfflineIdentity(initialPartition,readOfflineIdentity()))invalidated=true
  }
  const storage=(event:StorageEvent)=>{if(event.key===null||event.key===offlineIdentityKey)changed()}
  const assertCurrent=()=>{
    if(closed||invalidated||!scopeCurrent()||!navigator.onLine||
      identity!==null&&!sameOfflineIdentity(actor(identity),readOfflineIdentity()))throw Error("PDF import origin changed")
  }
  window.addEventListener(offlineIdentityEvent,changed);window.addEventListener("storage",storage)
  const close=()=>{if(closed)return;closed=true;unsubscribe();window.removeEventListener(offlineIdentityEvent,changed);window.removeEventListener("storage",storage)}
  const verify=async()=>{
    assertCurrent()
    if(identity){
      const current=await currentJazzIdentity()
      assertCurrent()
      if(!sameActor(current,identity))throw Error("PDF import account changed")
    }
  }
  const importId=crypto.randomUUID()
  try{
    assertCurrent()
    if(desktop){
      if(!resolveParseClient({signedIn:false,deviceLocal:true,byokKey:useByokStore.getState().parseKey}))throw Error("PDF parsing is unavailable on this device")
    }else{
      identity=await discoverDeviceLocalPdf(()=>!closed&&!invalidated&&scopeCurrent())
      if(!identity)throw Error("PDF parsing is unavailable on this device")
      initialPartition=actor(identity)
      await verify()
    }
    const parse=async(file:File):Promise<ParseResponse>=>{
      if(!file.size||file.size>5*1024*1024||!(/\.pdf$/i.test(file.name)||file.type==="application/pdf"))throw Error("Upload must be a PDF under 5 MB")
      await verify()
      let parsed:ParseResponse
      if(desktop){
        const client=resolveParseClient({signedIn:false,deviceLocal:true,byokKey:useByokStore.getState().parseKey})
        if(!client)throw Error("PDF parsing is unavailable on this device")
        parsed=await client.parse(file)
      }else{
        // Reconfirm the server policy after replacement consent as well as actor.
        const current=await discoverDeviceLocalPdf(()=>{try{assertCurrent();return true}catch{return false}})
        if(!identity||!sameActor(current,identity))throw Error("PDF parsing is unavailable or account changed")
        await verify()
        const response=await fetch(path,{method:"POST",credentials:"include",cache:"no-store",redirect:"error",
          headers:{...headers(identity),"Content-Type":"application/pdf","X-Import-Id":importId},body:file})
        await verify()
        if(!response.ok)throw Error("PDF parsing failed: "+response.status)
        parsed=resultSchema.parse(await response.json())
      }
      await verify()
      if(!parsed.markdown.trim()||parsed.markdown.length>200000||!Number.isInteger(parsed.pages)||parsed.pages<1||parsed.pages>30)
        throw Error("Document must contain readable text and at most 30 pages and 200,000 extracted characters")
      return parsed
    }
    return {parse,verify,assertCurrent,close}
  }catch(error){close();throw error}
}
