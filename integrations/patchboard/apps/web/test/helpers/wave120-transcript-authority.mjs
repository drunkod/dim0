import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {app} from "@patchboard/jazz-schema";

/** Independent inspection of the actual persisted Jazz store after the
 * installed journey. No direct writes, no derived-cache substitution. */
export async function wave120TranscriptAuthority(db,proof){
  const {boardId,threadId,firstThreadId,secondThreadId,first,committed,firstCommitted,secondCommitted,writes,threadIds}=proof,accountId=first.actorId;
  const board=await db.one(app.boards.where({id:boardId}));
  assert.equal(board.ownerId,accountId);
  const receipt=await db.one(app.boardAdoptionReceipts.where({id:boardId}));
  assert.equal(receipt.boardId,boardId);assert.equal(receipt.actorId,accountId);assert.equal(receipt.requestId,first.requestId);
  assert.equal(receipt.capturedSeq,first.capturedSeq);assert.equal(receipt.entityCount,first.entities.length);
  const fingerprint=createHash("sha256").update(JSON.stringify({title:first.title,capturedSeq:first.capturedSeq,entities:first.entities,documents:first.documents,transcript:first.transcript})).digest("hex");
  assert.equal(receipt.fingerprint,fingerprint);
  const threads=await db.all(app.assistantChatThreads.where({accountId,scopeKey:boardId,deleted:false}));
  assert.deepEqual(threads.map(row=>row.id).sort(),threadIds);
  const stores=[];
  for(const expected of [firstCommitted,secondCommitted,committed]){
    const id=expected.thread.threadId,version=id===threadId?3:1,count=id===threadId?4:2;
    const row=threads.find(t=>t.id===id);
    assert.equal(row.accountId,accountId);assert.equal(row.scopeKey,boardId);assert.equal(row.version,version);assert.equal(row.nextOrder,count);
    assert.equal(row.label,expected.thread.label);assert.equal(row.createdAtEpochMs,expected.thread.createdAtEpochMs);assert.equal(row.updatedAtEpochMs,expected.thread.updatedAtEpochMs);
    const messages=(await db.all(app.assistantChatMessages.where({accountId,threadId:id}))).sort((a,b)=>a.order-b.order);
    assert.deepEqual(messages.map(m=>m.order),Array.from({length:count},(_,i)=>i));
    assert.deepEqual(messages.map(m=>m.messageId),expected.messages.map(m=>m.id));assert.deepEqual(messages.map(m=>m.message),expected.messages);
    assert.deepEqual(messages.slice(0,2).map(m=>m.message),first.transcript.find(t=>t.threadId===id).messages);
    const receipts=await db.all(app.assistantChatReceipts.where({accountId,threadId:id}));
    assert.equal(receipts.length,id===threadId?2:0);
    if(id===threadId)for(const w of writes){
      const row=receipts.find(r=>r.requestId===w.body.requestId);
      assert.ok(row);assert.equal(row.committedVersion,w.body.expectedVersion+1);
      const expected=createHash("sha256").update(JSON.stringify({expectedVersion:w.body.expectedVersion,change:w.body.change})).digest("hex");
      assert.equal(row.fingerprint,expected);
    }
    stores.push({threadId:id,threadVersion:row.version,nextOrder:row.nextOrder,orderedMessageIds:messages.map(m=>m.messageId),orderedMessages:messages.map(m=>m.message),
      followUpReceipts:receipts.map(r=>({requestId:r.requestId,committedVersion:r.committedVersion,fingerprint:r.fingerprint})).sort((a,b)=>a.committedVersion-b.committedVersion)});
  }
  assert.equal(new Set([threadId,firstThreadId,secondThreadId]).size,3);
  const docRows=await db.all(app.canvasDocumentTexts.where({boardId}));
  assert.equal(docRows.length,1);assert.equal(docRows[0].version,1);assert.equal(docRows[0].pages,2);assert.deepEqual(docRows[0].chunks,first.documents[0].chunks);
  return {canonicalJazzStore:true,boardId,threadIds,accountId,boardAdoptionRequestId:receipt.requestId,boardAdoptionFingerprint:fingerprint,
    stores,documentPages:docRows[0].pages,originalTranscriptsRetained:true,firstTwoThreadsUnchanged:true};
}
