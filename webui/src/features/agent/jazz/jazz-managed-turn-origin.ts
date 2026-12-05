import type {JazzChatScope} from "./jazz-chat-history"

export type ManagedTurnOrigin=Readonly<{
  key:string;subjectId:string;accountId:string;boardId:string;threadId:string|null
  submissionId:string;runId:string;status:"pending"|"completed";createdAt:number
}>
type Verify=()=>Promise<void>
const DB="dim0-jazz-managed-turn-origins-v1",STORE="origins"
export const managedOriginScopeKey=(scope:JazzChatScope)=>JSON.stringify([scope.subjectId,scope.accountId,scope.boardId,scope.conversationId??null])
const keyFor=(scope:JazzChatScope,submissionId:string)=>JSON.stringify([managedOriginScopeKey(scope),submissionId])
const matches=(row:ManagedTurnOrigin,scope:JazzChatScope)=>row.subjectId===scope.subjectId&&row.accountId===scope.accountId&&row.boardId===scope.boardId&&row.threadId===(scope.conversationId??null)
const same=(a:ManagedTurnOrigin,b:ManagedTurnOrigin)=>a.key===b.key&&a.subjectId===b.subjectId&&a.accountId===b.accountId&&a.boardId===b.boardId&&a.threadId===b.threadId&&a.submissionId===b.submissionId&&a.runId===b.runId&&a.createdAt===b.createdAt
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
function validate(row:ManagedTurnOrigin){
  if(!uuid.test(row.runId)||!uuid.test(row.submissionId)||!["pending","completed"].includes(row.status)||
    !Number.isSafeInteger(row.createdAt)||row.createdAt<0||
    row.key!==keyFor({subjectId:row.subjectId,accountId:row.accountId,boardId:row.boardId,conversationId:row.threadId??undefined},row.submissionId))
    throw Error("Invalid managed turn origin")
  return row
}
const request=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error("Managed turn storage failed"))})
const completed=(tx:IDBTransaction)=>new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error??Error("Managed turn storage failed"))})
const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open(DB,1)
  r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:"key"})
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error("Managed turn storage failed"))
})
/** This is correlation metadata, not an execution receipt. A pending row
 * may mean never dispatched, dispatched, or committed with lost ack. */
export async function beginManagedTurnOrigin(scope:JazzChatScope,submissionId:string,verify:Verify):Promise<ManagedTurnOrigin>{
  const fixed={...scope}
  await verify()
  if(!uuid.test(submissionId))throw Error("Invalid submission identity")
  const db=await open()
  try{
    const tx=db.transaction(STORE,"readwrite"),done=completed(tx),store=tx.objectStore(STORE),key=keyFor(fixed,submissionId)
    const previous=await request(store.get(key)) as ManagedTurnOrigin|undefined
    const row=previous??{key,subjectId:fixed.subjectId,accountId:fixed.accountId,boardId:fixed.boardId,threadId:fixed.conversationId??null,submissionId,runId:crypto.randomUUID(),status:"pending" as const,createdAt:Date.now()}
    if(!previous)store.add(row)
    await done
    validate(row)
    if(!matches(row,fixed)||row.submissionId!==submissionId)throw Error("Managed turn origin mismatch")
    await verify()
    return row
  }finally{db.close()}
}
export async function completeManagedTurnOrigin(origin:ManagedTurnOrigin,verify:Verify):Promise<void>{
  await verify()
  validate(origin)
  const db=await open()
  try{
    const tx=db.transaction(STORE,"readwrite"),done=completed(tx),store=tx.objectStore(STORE)
    const current=await request(store.get(origin.key)) as ManagedTurnOrigin|undefined
    if(!current||!same(current,origin)){await done;throw Error("Managed turn origin mismatch")}
    validate(current)
    if(current.status==="pending")store.put({...current,status:"completed"})
    await done
    await verify()
  }finally{db.close()}
}
/** Recovery is read-only. Never resume inference or replay a provider call. */
export async function recoverManagedTurnOrigins(scope:JazzChatScope,verify:Verify):Promise<ManagedTurnOrigin[]>{
  const fixed={...scope}
  await verify()
  const db=await open()
  try{
    const tx=db.transaction(STORE,"readonly"),done=completed(tx)
    const rows=await request(tx.objectStore(STORE).getAll()) as ManagedTurnOrigin[]
    await done
    await verify()
    return rows.filter(row=>matches(row,fixed)).map(validate).sort((a,b)=>a.createdAt-b.createdAt||a.submissionId.localeCompare(b.submissionId))
  }finally{db.close()}
}
export const managedTurnRecoveryNotice="A previous managed turn may be incomplete. Reloading does not retry it."
export const managedTurnRecoveryUnavailable="Unable to read managed turn recovery."
