import {expect,vi} from "vitest"
import { createLocalStores,getLocalStores } from "@/features/local-stores"
import type { StorageEngine } from "../persist/local/engine"
import type { JazzBoardReplicaRecord,JazzNoteOutboxRecord } from "../persist/local/idb"
import { currentJazzIdentity } from "./jazz-auth-client"
import { JazzCanvasApiError,loadJazzCanvas,patchJazzCanvasMarkdown,formatJazzCanvasEntity,type JazzCanvasRecord,type JazzCanvasSnapshot } from "./jazz-canvas-api"
import { rememberVerifiedOfflineIdentity } from "./jazz-offline-identity"
import { JazzOfflineReplica } from "./jazz-offline-replica"
import { reviewedGeometryReceiptId } from "./jazz-note-outbox"
import { saveOfflineMarkdown,saveOfflinePosition,saveOfflineSize } from "./jazz-offline-markdown"

const identity={id:"subject-a",accountId:"account-a",name:"Account A"}
export const scope={subjectId:identity.id,accountId:identity.accountId,boardId:"board-a"}
export const note:JazzCanvasRecord={id:"note-a",boardId:scope.boardId,kind:"node",version:1,updatedBy:"owner",
  payload:{id:"note-a",graphUid:scope.boardId,type:"note",style:{type:"rectangle"},label:{markdown:"Original title",color:"blue"},content:{markdown:"Original body"},minWidth:80,minHeight:60,properties:{nodePosition:{type:"position",position:{x:40,y:40}},nodeSize:{type:"size",size:{width:320,height:180}}},version:1}}
export const second:JazzCanvasRecord={...structuredClone(note),id:"note-b",payload:{...structuredClone(note.payload),id:"note-b",label:{markdown:"Independent B"},content:{markdown:"Original B"}}}
const snapshot:JazzCanvasSnapshot={board_id:scope.boardId,role:"member",entities:[note,second]}
export const setOnline=(value:boolean)=>vi.spyOn(navigator,"onLine","get").mockReturnValue(value)
export const prepare=async(engine:StorageEngine,role:JazzCanvasSnapshot["role"]="member")=>{
  const replica=new JazzOfflineReplica(engine)
  await replica.save(scope,"Offline edit fixture",{...snapshot,role})
  return (await replica.read(scope))!
}
export function setup(engine:StorageEngine){
  const storage=new Map<string,string>()
  vi.stubGlobal("localStorage",{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)})
  rememberVerifiedOfflineIdentity(scope)
  vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
  vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
  vi.mocked(loadJazzCanvas).mockResolvedValue(snapshot)
  vi.mocked(patchJazzCanvasMarkdown).mockImplementation(async(boardId,id,version,_requestId,patch)=>({
    ...note,boardId,id,version:version+1,updatedBy:identity.accountId,receiptId:"receipt",eventId:"event",previousVersion:version,replayed:false,
    payload:{...note.payload,version:version+1,...("label_markdown" in patch?{label:{...note.payload.label as object,markdown:patch.label_markdown}}:{}),...("content_markdown" in patch?{content:{markdown:patch.content_markdown}}:{})},
  }))
  vi.mocked(formatJazzCanvasEntity).mockImplementation(async(_board,input)=>({
    receiptId:"format-receipt",replayed:false,entities:[{id:String(input.entity_id),version:Number(input.expected_version)+1,updatedBy:identity.accountId}],
  }))
  setOnline(false)
}

export const resize={width:480,height:240},move={x:140,y:160},body="Triple A saved body",bodyB="Independent B saved body"
export async function saveInterleaved(record:JazzBoardReplicaRecord){
  const first=await saveOfflineMarkdown(record,scope,note.id,body,[])
  const b=await saveOfflineMarkdown(record,scope,second.id,bodyB,[])
  const middle=await saveOfflinePosition(record,scope,note.id,move,[first])
  const last=await saveOfflineSize(record,scope,note.id,resize,[first,middle])
  return {a:[first,middle,last],b}
}
export function backend(rows:JazzNoteOutboxRecord[],options:{conflictAt?:number}={}){
  const current=new Map([note,second].map(row=>[row.id,structuredClone(row)]))
  let loseId:string|undefined
  const receipts=new Map<string,JazzCanvasRecord>(),calls:string[]=[]
  const aRows=rows.filter(row=>row.entityId===note.id)
  const compete=()=>{
    const old=current.get(note.id)!
    current.set(note.id,{...old,version:old.version+1,updatedBy:"other-writer",payload:{...old.payload,version:old.version+1,label:{...old.payload.label as object,markdown:"Remote A title"}}})
  }
  if(options.conflictAt===0)compete()
  const dispatch=async(id:string,requestId:string,version:number,patch:JazzNoteOutboxRecord["patch"])=>{
    const row=rows.find(item=>item.requestId===requestId)!
    expect(row).toBeDefined();expect([id,version,patch]).toEqual([row.entityId,row.expectedVersion,row.patch])
    calls.push(requestId)
    const prior=receipts.get(requestId)
    if(prior)return {row,saved:prior,replayed:true}
    const old=current.get(id)!
    if(version!==old.version)throw new JazzCanvasApiError(409,"cross-note stale")
    const saved:JazzCanvasRecord={...old,version:version+1,updatedBy:identity.accountId,payload:{...old.payload,version:version+1,
      ...("label_markdown" in patch?{label:{...old.payload.label as object,markdown:patch.label_markdown}}:{}),
      ...("content_markdown" in patch?{content:{markdown:patch.content_markdown}}:{}),
      ...("size" in patch?{properties:{...old.payload.properties as object,nodeSize:{type:"size",size:patch.size}}}:{}),
      ...("position" in patch?{properties:{...old.payload.properties as object,nodePosition:{type:"position",position:patch.position}}}:{})}}
    current.set(id,saved);receipts.set(requestId,structuredClone(saved))
    if(options.conflictAt!==undefined&&options.conflictAt>0&&requestId===aRows[options.conflictAt-1].requestId)compete()
    if(loseId===requestId){loseId=undefined;throw Error("lost acknowledgement after commit")}
    return {row,saved,replayed:false}
  }
  vi.mocked(loadJazzCanvas).mockImplementation(async()=>({...snapshot,entities:[...current.values()].map(row=>structuredClone(row))}))
  vi.mocked(patchJazzCanvasMarkdown).mockImplementation(async(boardId,id,version,requestId,patch,account)=>{
    expect([boardId,account]).toEqual([scope.boardId,scope.accountId])
    const r=await dispatch(id,requestId,version,patch as JazzNoteOutboxRecord["patch"])
    return {...r.saved,previousVersion:version,receiptId:"receipt-"+requestId,eventId:"event-"+requestId,replayed:r.replayed}
  })
  vi.mocked(formatJazzCanvasEntity).mockImplementation(async(boardId,input,account)=>{
    expect([boardId,account]).toEqual([scope.boardId,scope.accountId])
    const r=await dispatch(String(input.entity_id),String(input.request_id),Number(input.expected_version),input.patch as JazzNoteOutboxRecord["patch"])
    return {receiptId:await reviewedGeometryReceiptId(r.row),replayed:r.replayed,entities:[{id:r.saved.id,version:r.saved.version,updatedBy:r.saved.updatedBy}]}
  })
  return {calls,current:(id:string)=>structuredClone(current.get(id)!),receipts,loseOnce:(id:string)=>{loseId=id}}
}
