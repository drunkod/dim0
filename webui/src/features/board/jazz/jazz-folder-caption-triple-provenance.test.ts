import { afterEach,describe,expect,it } from "vitest"
import { createHash } from "node:crypto"
import { InMemoryEngine } from "../persist/local/in-memory-engine"
import type { JazzNoteOutboxRecord } from "../persist/local/idb"
import { JazzNoteOutbox,folderBodyReceiptIds,reviewedGeometryReceiptId,validFolderGeometryDraft } from "./jazz-note-outbox"

const scope={accountId:"account",subjectId:"subject",boardId:"board"}
const entityId="child",parentId="folder"
const requestId=(n:number)=>"caption-triple-"+n
const engines:InMemoryEngine[]=[]
afterEach(()=>{for(const engine of engines.splice(0))engine.close()})

async function journal(){
  const engine=new InMemoryEngine()
  engines.push(engine)
  const outbox=new JazzNoteOutbox(engine),rows:JazzNoteOutboxRecord[]=[]
  const patches:JazzNoteOutboxRecord["patch"][]=[{position:{x:140,y:160}},{size:{width:480,height:240}},{label_markdown:"Saved caption"}]
  for(const [index,patch] of patches.entries()){
    rows.push(await outbox.enqueue({...scope,entityId,baseVersion:1,requestId:requestId(index+1),patch,geometryParentId:parentId,requireEmpty:true,appendAfter:rows}))
  }
  return {engine,outbox,rows}
}
const geometryReceipt=async(row:JazzNoteOutboxRecord)=>({id:entityId,version:row.expectedVersion+1,updatedBy:scope.accountId,
  receiptId:await reviewedGeometryReceiptId(row),replayed:false})
const independentId=(...parts:string[])=>{
  const bytes=createHash("sha256").update(parts.join("\0")).digest().subarray(0,16)
  bytes[6]=(bytes[6]&15)|0x50;bytes[8]=(bytes[8]&63)|0x80
  const h=bytes.toString("hex")
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-")
}
describe("folder caption triple receipt provenance",()=>{
  it("retains the caption-only suffix through stale conflict review and exact receipt validation",async()=>{
    const {outbox,rows}=await journal(),[first,second,third]=rows
    await outbox.acknowledge(first,await geometryReceipt(first))
    await outbox.acknowledge(second,await geometryReceipt(second))
    expect(await outbox.list(scope)).toEqual([third])
    expect(third).toMatchObject({mixedAfter:second.requestId,mixedThird:true,mixedSize:true,geometryParentId:parentId})
    await outbox.markConflict(third,true)
    const pending=await outbox.list(scope)
    expect(pending).toEqual([{...third,state:"conflict",mixedStale:true,geometryStale:true}])
    const [replacement]=(await outbox.resolveMixedConflict(scope,pending,4,"apply-draft",[requestId(4)],()=>{}))!
    expect(replacement).toMatchObject({reviewedFrom:third.requestId,mixedAfter:second.requestId,mixedThird:true,mixedSize:true,
      geometryParentId:parentId,expectedVersion:4,patch:{label_markdown:"Saved caption"}})
    expect(validFolderGeometryDraft(replacement)).toBe(true)
    const receiptId=independentId("dim0:canvas-patch:receipt:v1",scope.boardId,scope.accountId,replacement.requestId)
    const eventId=independentId("dim0:canvas-patch:event:v1",receiptId)
    expect(await folderBodyReceiptIds(replacement)).toEqual({receiptId,eventId})
    const exact={id:entityId,boardId:scope.boardId,kind:"node",version:5,previousVersion:4,updatedBy:scope.accountId,receiptId,eventId,replayed:true,
      payload:{id:entityId,graphUid:scope.boardId,parentId,version:5,label:{markdown:"Saved caption",color:"blue"},content:{markdown:"Peer body"}}}
    for(const bad of [{...exact,receiptId:"bad"},{...exact,eventId:"bad"},{...exact,payload:{...exact.payload,parentId:"elsewhere"}},{...exact,previousVersion:3}]){
      await expect(outbox.acknowledge(replacement,bad)).rejects.toThrow()
      expect(await outbox.list(scope)).toEqual([replacement])
    }
    await outbox.acknowledge(replacement,exact)
    expect(await outbox.list(scope)).toEqual([])
  })
  it("rejects a forged caption/body suffix instead of dispatching it",async()=>{
    const {engine,outbox,rows}=await journal(),[first,second,third]=rows
    await outbox.acknowledge(first,await geometryReceipt(first))
    // The second row's mixedSize can legitimately be true for a text
    // successor after a committed resize. The invalid combination is two
    // different text fields in a triple suffix, not the marker itself.
    const forged={...second,patch:{content_markdown:"Wrong second field"},boundBody:true as const}
    await engine.put("jazz_note_outbox",forged)
    expect(validFolderGeometryDraft(forged)).toBe(true)
    expect(await outbox.isPendingHead(forged)).toBe(false)
    expect(await outbox.isPendingHead(third)).toBe(false)
    await engine.put("jazz_note_outbox",second)
    expect(await outbox.isPendingHead(second)).toBe(true)
  })
})
