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
test("Wave118 atomic owner-only thread + page-tagged PDF adoption, exact replay and stale canonical rejection",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave118-transcript-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const uid=()=>randomUUID(),actorId=uid(),boardId=uid(),threadId=uid(),viewer=uid(),docId=uid(),noteId=uid();
  const sourceChatId=threadId.replace(/-/g,""),title="Paged.pdf";
  const messages=[
    {id:"local-1800000000000-9",role:"user",content:{markdown:"Find the lighthouse."},chatUid:threadId,createdAt:"2026-12-01T10:00:00Z",properties:{context:{type:"text",text:"Selected document"}}},
    {id:"local-1800000000000-8",role:"assistant",content:{markdown:"Page 2: The amber lighthouse is ready."},chatUid:threadId,createdAt:"2026-12-01T10:00:01Z",properties:{reasoning:{type:"reasoning",reasoning:[{type:"reasoning_step",id:"r1",reasoning:"",message:"Page 2: The amber lighthouse is ready."}]}}}
  ];
  const transcript={sourceChatId,threadId,label:"Original local conversation",createdAtEpochMs:1000,updatedAtEpochMs:2000,messages};
  const base=(id,patch={})=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:id},content:{markdown:"Original body"},style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x:2,y:3}}},...patch});
  const entities=[{kind:"node",payload:base(noteId)},{kind:"node",payload:base(docId,{type:"document",label:{markdown:title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}})}];
  const documents=[{id:docId,title,pages:2,chunks:[{index:0,text:"PAGE ONE DECOY",page:1},{index:1,text:"The amber lighthouse is ready.",page:2}]}];
  const input={boardId,actorId,title:"Adopted PDF and thread",requestId:"adopt-private-thread",capturedSeq:3,entities,documents,transcript};
  const noWrites=async()=>{
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);
    assert.equal(await server.db.one(app.boardAdoptionReceipts.where({id:boardId})),null);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.assistantChatThreads.where({accountId:actorId,scopeKey:boardId}))).length,0);
    assert.equal((await server.db.all(app.assistantChatMessages.where({accountId:actorId,threadId}))).length,0);
  };
  try{
    for(const invalid of [
      null,{...transcript,threadId:uid()},{...transcript,label:"x".repeat(121)},{...transcript,createdAtEpochMs:2001},
      {...transcript,messages:[]},{...transcript,messages:[messages[0]]},{...transcript,messages:[messages[1],messages[0]]},
      {...transcript,messages:[messages[0],{...messages[1],id:messages[0].id}]},
      {...transcript,messages:[messages[0],{...messages[1],chatUid:uid()}]},
      {...transcript,messages:[messages[0],{...messages[1],streaming:true}]},
      {...transcript,messages:[messages[0],{...messages[1],properties:{token:"fixture-secret-key"}}]},
      {...transcript,messages:[messages[0],{...messages[1],content:{markdown:"blob:local-object"}}]}
    ]){await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,transcript:invalid}),CanvasInvalid);await noWrites();}
    // A real conflicting private thread owned by a different account must
    // abort the entire board transaction, not replace or reveal that thread.
    const foreign=uid(),foreignThreadId=uid();
    const foreignThread=await createAssistantThread(server.db,foreign,{threadId:foreignThreadId,scopeKey:"global",label:"Unrelated",requestId:"foreign-create"});
    const conflictingTranscript={...transcript,sourceChatId:foreignThreadId.replace(/-/g,""),threadId:foreignThreadId,messages:messages.map(m=>({...m,chatUid:foreignThreadId}))};
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,transcript:conflictingTranscript}),CanvasConflict);
    await noWrites();
    assert.equal((await server.db.all(app.assistantChatMessages.where({accountId:actorId,threadId:foreignThreadId}))).length,0);
    assert.deepEqual((await readAssistantThread(server.db,foreign,foreignThreadId)).thread,foreignThread.thread);
    // Jazz permanently reserves deleted row IDs. Keep this independent
    // conflicting thread intact and use the original distinct fixture ID.
    const receipt=await adoptCapturedBoard(server.db,input);assert.equal(receipt.entityCount,2);assert.equal(receipt.replayed,false);
    const original=await readAssistantThread(server.db,actorId,threadId);
    assert.deepEqual(original.messages,messages);assert.equal(original.thread.version,1);assert.equal(original.thread.nextOrder,2);
    assert.equal(original.thread.label,transcript.label);assert.equal(original.thread.createdAtEpochMs,1000);assert.equal(original.thread.updatedAtEpochMs,2000);
    assert.equal(original.thread.scopeKey,boardId);assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input),{boardId,verified:true,documentCount:1,threadId});
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
    assert.equal((await listCanvasEntities(server.db,boardId,viewer)).length,2);
    assert.deepEqual((await listAssistantThreads(server.db,viewer,boardId)).threads,[]);
    await assert.rejects(()=>readAssistantThread(server.db,viewer,threadId),/THREAD_NOT_FOUND/);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...input,actorId:viewer}),CanvasPermissionDenied);
    const citation=await searchCanvasDocuments(server.db,boardId,viewer,{query:"lighthouse"});
    assert.deepEqual(citation.results,[{chunkId:docId+"#1",docId,docTitle:title,text:"The amber lighthouse is ready.",page:2,documentVersion:1,entityVersion:1}]);
    const modified={...input,transcript:{...transcript,messages:[messages[0],{...messages[1],content:{markdown:"Changed"}}]}};
    await assert.rejects(()=>adoptCapturedBoard(server.db,modified),BoardAdoptionConflict);
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.deepEqual(await readAssistantThread(server.db,actorId,threadId),original);
    assert.equal((await listAssistantThreads(server.db,actorId,boardId)).threads.length,1);
    const rows=await server.db.all(app.assistantChatMessages.where({accountId:actorId,threadId}));
    assert.deepEqual(rows.sort((a,b)=>a.order-b.order).map(r=>[r.order,r.messageId]),messages.map((m,i)=>[i,m.id]));
    assert.equal(rows.length,2);
    const previous=(await listCanvasEntities(server.db,boardId,actorId)).map(({kind,version,payload})=>({kind,version,payload}));
    const desired=entities.map(row=>row.payload.id===noteId?{...row,payload:{...row.payload,content:{markdown:"Saved tail"}}}:row);
    const tail={initial:input,previousCapturedSeq:3,previous,capturedSeq:4,requestId:"thread-note-tail",entities:desired};
    const reconciled=await reconcileBoardAdoptionTail(server.db,tail);assert.equal(reconciled.capturedSeq,4);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,tail),{...reconciled,replayed:true});
    assert.deepEqual(await readAssistantThread(server.db,actorId,threadId),original);
    const nextMessages=[{id:uid(),chatUid:threadId,role:"user",content:{markdown:"Follow-up question"},properties:{}},{id:uid(),chatUid:threadId,role:"assistant",content:{markdown:"Follow-up answer"},properties:{}}];
    const command={threadId,expectedVersion:1,requestId:"canonical-follow-up",change:{kind:"merge",messages:nextMessages}};
    const next=await mutateAssistantThread(server.db,actorId,command);assert.equal(next.thread.version,2);assert.equal(next.thread.nextOrder,4);
    assert.deepEqual(await mutateAssistantThread(server.db,actorId,command),{...next,replayed:true});
    const after=await readAssistantThread(server.db,actorId,threadId);assert.deepEqual(after.messages,[...messages,...nextMessages]);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    const base2=(await listCanvasEntities(server.db,boardId,actorId)).map(({kind,version,payload})=>({kind,version,payload}));
    const stale={...tail,previous:base2,previousCapturedSeq:4,capturedSeq:5,requestId:"stale-private-thread-tail"};
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,stale),CanvasConflict);
    assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId}))).length,1);
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.deepEqual(await readAssistantThread(server.db,actorId,threadId),after);
    assert.deepEqual(await searchCanvasDocuments(server.db,boardId,viewer,{query:"lighthouse"}),citation);
    console.log("WAVE118_ATOMIC_THREAD_ADOPTION_PASS",JSON.stringify({zeroMalformedWrites:true,collisionAtomic:true,exactReplay:true,originalIds:true,canonicalFollowUp:true,staleRejected:true,privateViewerDenied:true,pdfPage:2}));
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
