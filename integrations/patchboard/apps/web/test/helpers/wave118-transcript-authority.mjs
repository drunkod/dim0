import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {app} from "@patchboard/jazz-schema";

/** Independent inspection of the actual persisted Jazz store after the
 * installed journey. No direct writes, no derived-cache substitution. */
export async function wave118TranscriptAuthority(db,proof){
  const {boardId,threadId,first,committed,writes}=proof,accountId=first.actorId;
  const board=await db.one(app.boards.where({id:boardId}));
  assert.equal(board.ownerId,accountId);
  const receipt=await db.one(app.boardAdoptionReceipts.where({id:boardId}));
  assert.equal(receipt.boardId,boardId);assert.equal(receipt.actorId,accountId);assert.equal(receipt.requestId,first.requestId);
  assert.equal(receipt.capturedSeq,first.capturedSeq);assert.equal(receipt.entityCount,first.entities.length);
  const fingerprint=createHash("sha256").update(JSON.stringify({title:first.title,capturedSeq:first.capturedSeq,entities:first.entities,documents:first.documents,transcript:first.transcript})).digest("hex");
  assert.equal(receipt.fingerprint,fingerprint);
  const threads=await db.all(app.assistantChatThreads.where({accountId,scopeKey:boardId,deleted:false}));
  assert.equal(threads.length,1);
  const row=threads[0];assert.equal(row.id,threadId);assert.equal(row.accountId,accountId);assert.equal(row.scopeKey,boardId);assert.equal(row.version,3);assert.equal(row.nextOrder,4);
  const messages=(await db.all(app.assistantChatMessages.where({accountId,threadId}))).sort((a,b)=>a.order-b.order);
  assert.deepEqual(messages.map(m=>m.order),[0,1,2,3]);assert.deepEqual(messages.map(m=>m.messageId),committed.messages.map(m=>m.id));
  assert.deepEqual(messages.map(m=>m.message),committed.messages);
  assert.deepEqual(messages.slice(0,2).map(m=>m.message),first.transcript.messages);
  const receipts=await db.all(app.assistantChatReceipts.where({accountId,threadId}));
  assert.equal(receipts.length,2);
  for(const w of writes){
    const row=receipts.find(r=>r.requestId===w.body.requestId);
    assert.ok(row);assert.equal(row.committedVersion,w.body.expectedVersion+1);
    const expected=createHash("sha256").update(JSON.stringify({expectedVersion:w.body.expectedVersion,change:w.body.change})).digest("hex");
    assert.equal(row.fingerprint,expected);
  }
  const docRows=await db.all(app.canvasDocumentTexts.where({boardId}));
  assert.equal(docRows.length,1);assert.equal(docRows[0].version,1);assert.equal(docRows[0].pages,2);assert.deepEqual(docRows[0].chunks,first.documents[0].chunks);
  return {canonicalJazzStore:true,boardId,threadId,accountId,boardAdoptionRequestId:receipt.requestId,boardAdoptionFingerprint:fingerprint,
    threadVersion:row.version,nextOrder:row.nextOrder,orderedMessageIds:messages.map(m=>m.messageId),orderedMessages:messages.map(m=>m.message),
    followUpReceipts:receipts.map(r=>({requestId:r.requestId,committedVersion:r.committedVersion,fingerprint:r.fingerprint})).sort((a,b)=>a.committedVersion-b.committedVersion),
    documentPages:docRows[0].pages,originalTranscriptRetained:true};
}
