import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {adoptCapturedBoard,BoardAdoptionConflict} from "../src/board-adoption.ts";
import {verifyAdoptedDocumentCapture,reconcileBoardAdoptionTail} from "../src/board-adoption-reconcile.ts";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities} from "../src/canvas-entity-service.ts";
import {createAssistantThread,listAssistantThreads,readAssistantThread,mutateAssistantThread} from "../src/assistant-chat-threads.ts";
import {searchCanvasDocuments} from "../src/canvas-document.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("Wave120 atomic full transcript batch, third-thread collision, exact replay and isolated third follow-up",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave120-transcript-batch-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const uid=()=>randomUUID(),actorId=uid(),boardId=uid(),threadId='116dff07-51d9-4c93-b192-1196e8688098',secondId='226dff07-51d9-4c93-b192-1196e8688098',viewer=uid(),docId=uid(),noteId=uid();
  const sourceChatId=threadId.replace(/-/g,""),title="Paged.pdf";
  const messages=[
    {id:"local-1800000000000-9",role:"user",content:{markdown:"Find the lighthouse."},chatUid:threadId,createdAt:"2026-12-01T10:00:00Z",properties:{context:{type:"text",text:"Selected document"}}},
    {id:"local-1800000000000-8",role:"assistant",content:{markdown:"Page 2: The amber lighthouse is ready."},chatUid:threadId,createdAt:"2026-12-01T10:00:01Z",properties:{reasoning:{type:"reasoning",reasoning:[{type:"reasoning_step",id:"r1",reasoning:"",message:"Page 2: The amber lighthouse is ready."}]}}}
  ];
  const transcript={sourceChatId,threadId,label:"Original local conversation",createdAtEpochMs:1000,updatedAtEpochMs:2000,messages};
  const secondMessages=messages.map((m,i)=>({...m,chatUid:secondId,content:{markdown:i===0?"Second private question":"Second private answer"},properties:{}}));
  const second={sourceChatId:secondId.replace(/-/g,""),threadId:secondId,label:"Second local conversation",createdAtEpochMs:3000,updatedAtEpochMs:4000,messages:secondMessages};
  const thirdId="326dff07-51d9-4c93-b192-1196e8688098";
  const thirdMessages=messages.map((m,i)=>({...m,chatUid:thirdId,content:{markdown:i===0?"Third private question":"Third private answer"},properties:{}}));
  const third={sourceChatId:thirdId.replace(/-/g,""),threadId:thirdId,label:"Third local conversation",createdAtEpochMs:5000,updatedAtEpochMs:6000,messages:thirdMessages};
  const pair=[transcript,second,third],threadIds=[threadId,secondId,thirdId];
  const base=(id,patch={})=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:id},content:{markdown:"Original body"},style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x:2,y:3}}},...patch});
  const entities=[{kind:"node",payload:base(noteId)},{kind:"node",payload:base(docId,{type:"document",label:{markdown:title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}})}];
  const documents=[{id:docId,title,pages:2,chunks:[{index:0,text:"PAGE ONE DECOY",page:1},{index:1,text:"The amber lighthouse is ready.",page:2}]}];
  const input={boardId,actorId,title:"Adopted PDF and thread",requestId:"adopt-private-thread",capturedSeq:3,entities,documents,transcript:pair};
  const noWrites=async()=>{
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);
    assert.equal(await server.db.one(app.boardAdoptionReceipts.where({id:boardId})),null);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.assistantChatThreads.where({accountId:actorId,scopeKey:boardId}))).length,0);
    assert.equal((await server.db.all(app.assistantChatMessages.where({accountId:actorId}))).length,0);
    assert.equal((await server.db.all(app.assistantChatReceipts.where({accountId:actorId}))).length,0);
  };
  try{
    for(const invalid of [null,[transcript],[second,transcript],[transcript,transcript],[transcript,second,second],
      [transcript,{...second,sourceChatId:threadId}],
      [transcript,{...second,messages:[secondMessages[0]]}],
      [transcript,{...second,messages:[secondMessages[0],{...secondMessages[1],chatUid:threadId}]}],
      pair.map(t=>({...t,messages:Array.from({length:252},(_,i)=>({...t.messages[i%2],id:"local-1800000000000-"+i}))})),
      pair.map(t=>({...t,messages:t.messages.map(m=>({...m,content:{markdown:"x".repeat(600000)}}))}))
    ]){await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,transcript:invalid}),CanvasInvalid);await noWrites();}
    const foreign=uid(),foreignThreadId="f26dff07-51d9-4c93-b192-1196e8688098";
    const foreignThread=await createAssistantThread(server.db,foreign,{threadId:foreignThreadId,scopeKey:"global",label:"Unrelated",requestId:"foreign-create"});
    const conflictingTranscript={...second,sourceChatId:foreignThreadId.replace(/-/g,""),threadId:foreignThreadId,messages:secondMessages.map(m=>({...m,chatUid:foreignThreadId}))};
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,transcript:[transcript,second,conflictingTranscript]}),CanvasConflict);
    await noWrites();
    assert.equal(await server.db.one(app.assistantChatThreads.where({id:threadId})),null);
    assert.equal(await server.db.one(app.assistantChatThreads.where({id:secondId})),null);
    assert.deepEqual((await readAssistantThread(server.db,foreign,foreignThreadId)).thread,foreignThread.thread);
    const receipt=await adoptCapturedBoard(server.db,input);assert.equal(receipt.entityCount,2);assert.equal(receipt.replayed,false);
    const original=await readAssistantThread(server.db,actorId,threadId);
    assert.deepEqual(original.messages,messages);assert.equal(original.thread.version,1);assert.equal(original.thread.nextOrder,2);
    assert.equal(original.thread.label,transcript.label);assert.equal(original.thread.createdAtEpochMs,1000);assert.equal(original.thread.updatedAtEpochMs,2000);
    assert.equal(original.thread.scopeKey,boardId);
    const originalSecond=await readAssistantThread(server.db,actorId,secondId);
    assert.deepEqual(originalSecond.messages,secondMessages);assert.equal(originalSecond.thread.version,1);assert.equal(originalSecond.thread.nextOrder,2);
    assert.equal(originalSecond.thread.label,second.label);assert.equal(originalSecond.thread.createdAtEpochMs,3000);assert.equal(originalSecond.thread.updatedAtEpochMs,4000);
    const originalThird=await readAssistantThread(server.db,actorId,thirdId);
    assert.deepEqual(originalThird.messages,thirdMessages);assert.equal(originalThird.thread.version,1);assert.equal(originalThird.thread.nextOrder,2);
    assert.equal(originalThird.thread.label,third.label);assert.equal(originalThird.thread.createdAtEpochMs,5000);assert.equal(originalThird.thread.updatedAtEpochMs,6000);
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input),{boardId,verified:true,documentCount:1,threadIds});
    const inventory=async()=>({
      boards:await server.db.all(app.boards.where({id:boardId})),
      threads:(await server.db.all(app.assistantChatThreads.where({accountId:actorId,scopeKey:boardId}))).sort((a,b)=>a.id.localeCompare(b.id)),
      messages:(await server.db.all(app.assistantChatMessages.where({accountId:actorId}))).sort((a,b)=>a.id.localeCompare(b.id)),
      receipts:await server.db.all(app.boardAdoptionReceipts.where({id:boardId})),
      threadReceipts:await server.db.all(app.assistantChatReceipts.where({accountId:actorId}))
    });
    const frozenInventory=await inventory();
    assert.equal(frozenInventory.boards.length,1);assert.equal(frozenInventory.threads.length,3);
    assert.equal(frozenInventory.messages.length,6);assert.equal(frozenInventory.receipts.length,1);assert.equal(frozenInventory.threadReceipts.length,0);
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
    assert.equal((await listCanvasEntities(server.db,boardId,viewer)).length,2);
    assert.deepEqual((await listAssistantThreads(server.db,viewer,boardId)).threads,[]);
    for(const id of threadIds)await assert.rejects(()=>readAssistantThread(server.db,viewer,id),/THREAD_NOT_FOUND/);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...input,actorId:viewer}),CanvasPermissionDenied);
    const citation=await searchCanvasDocuments(server.db,boardId,viewer,{query:"lighthouse"});
    assert.deepEqual(citation.results,[{chunkId:docId+"#1",docId,docTitle:title,text:"The amber lighthouse is ready.",page:2,documentVersion:1,entityVersion:1}]);
    const modified={...input,transcript:[transcript,second,{...third,messages:[thirdMessages[0],{...thirdMessages[1],content:{markdown:"Changed"}}]}]};
    await assert.rejects(()=>adoptCapturedBoard(server.db,modified),BoardAdoptionConflict);
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.deepEqual(await readAssistantThread(server.db,actorId,threadId),original);
    assert.deepEqual(await readAssistantThread(server.db,actorId,secondId),originalSecond);
    assert.deepEqual(await readAssistantThread(server.db,actorId,thirdId),originalThird);
    assert.deepEqual(await inventory(),frozenInventory);
    assert.deepEqual((await listAssistantThreads(server.db,actorId,boardId)).threads.map(t=>t.threadId).sort(),threadIds);
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input),{boardId,verified:true,documentCount:1,threadIds});
    const rows=await server.db.all(app.assistantChatMessages.where({accountId:actorId,threadId}));
    assert.deepEqual(rows.sort((a,b)=>a.order-b.order).map(r=>[r.order,r.messageId]),messages.map((m,i)=>[i,m.id]));
    assert.equal(rows.length,2);
    const previous=(await listCanvasEntities(server.db,boardId,actorId)).map(({kind,version,payload})=>({kind,version,payload}));
    const desired=entities.map(row=>row.payload.id===noteId?{...row,payload:{...row.payload,content:{markdown:"Saved tail"}}}:row);
    const tail={initial:input,previousCapturedSeq:3,previous,capturedSeq:4,requestId:"thread-note-tail",entities:desired};
    const reconciled=await reconcileBoardAdoptionTail(server.db,tail);assert.equal(reconciled.capturedSeq,4);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,tail),{...reconciled,replayed:true});
    assert.deepEqual(await readAssistantThread(server.db,actorId,threadId),original);
    assert.deepEqual(await readAssistantThread(server.db,actorId,secondId),originalSecond);
    const nextMessages=[{id:uid(),chatUid:thirdId,role:"user",content:{markdown:"Follow-up question"},properties:{}},{id:uid(),chatUid:thirdId,role:"assistant",content:{markdown:"Follow-up answer"},properties:{}}];
    const command={threadId:thirdId,expectedVersion:1,requestId:"canonical-follow-up",change:{kind:"merge",messages:nextMessages}};
    const next=await mutateAssistantThread(server.db,actorId,command);assert.equal(next.thread.version,2);assert.equal(next.thread.nextOrder,4);
    assert.deepEqual(await mutateAssistantThread(server.db,actorId,command),{...next,replayed:true});
    const after=await readAssistantThread(server.db,actorId,thirdId);assert.deepEqual(after.messages,[...thirdMessages,...nextMessages]);
    assert.deepEqual(await readAssistantThread(server.db,actorId,secondId),originalSecond);
    assert.deepEqual(await readAssistantThread(server.db,actorId,threadId),original);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    const base2=(await listCanvasEntities(server.db,boardId,actorId)).map(({kind,version,payload})=>({kind,version,payload}));
    const stale={...tail,previous:base2,previousCapturedSeq:4,capturedSeq:5,requestId:"stale-private-thread-tail"};
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,stale),CanvasConflict);
    assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId}))).length,1);
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.deepEqual(await readAssistantThread(server.db,actorId,thirdId),after);
    assert.deepEqual(await readAssistantThread(server.db,actorId,secondId),originalSecond);
    assert.deepEqual(await readAssistantThread(server.db,actorId,threadId),original);
    // A missing third thread must also reject the receipt-bound verifier.
    await mutateAssistantThread(server.db,actorId,{threadId:thirdId,expectedVersion:2,requestId:"delete-third",change:{kind:"delete"}});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    assert.deepEqual(await readAssistantThread(server.db,actorId,threadId),original);
    assert.equal((await listAssistantThreads(server.db,actorId,boardId)).threads.length,2);
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.equal((await listAssistantThreads(server.db,actorId,boardId)).threads.length,2);
    assert.deepEqual(await searchCanvasDocuments(server.db,boardId,viewer,{query:"lighthouse"}),citation);
    console.log("WAVE120_ATOMIC_TRANSCRIPT_BATCH_PASS",JSON.stringify({zeroMalformedWrites:true,thirdThreadCollisionAtomic:true,exactReplay:true,originalIds:true,canonicalFollowUp:true,staleRejected:true,missingThirdRejected:true,firstTwoThreadsUnchanged:true,privateViewerDenied:true,pdfPage:2}));
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
