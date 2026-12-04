import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type:"json" };
import { createAssistantThread, listAssistantThreads, readAssistantThread, mutateAssistantThread, AssistantThreadConflict } from "../src/assistant-chat-threads.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const path=await mkdtemp(join(tmpdir(),"patchboard-assistant-threads-"));
const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
let server=await open();
const owner=randomUUID(),viewer=randomUUID(),other=randomUUID(),board=randomUUID(),otherBoard=randomUUID();
const thread=randomUUID(),second=randomUUID(),globalThread=randomUUID();
const message=(id=randomUUID(),text="hello",threadId=thread)=>({id,role:"user",content:{markdown:text},chatUid:threadId,properties:{context:{type:"text",text:"safe"}}});
try{
  await test("account-private threads isolate board/global lists and viewers",async()=>{
    await server.db.insert(app.boards,{title:"Board",ownerId:owner},{id:board}).wait({tier:"global"});
    await server.db.insert(app.boards,{title:"Other",ownerId:other},{id:otherBoard}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"},{id:randomUUID()}).wait({tier:"global"});
    const command={threadId:thread,scopeKey:board,label:"Board thread",requestId:"create-1"};
    const created=await createAssistantThread(server.db,owner,command);
    assert.equal(created.replayed,false);
    assert.deepEqual(await createAssistantThread(server.db,owner,command),{...created,replayed:true});
    await assert.rejects(()=>createAssistantThread(server.db,owner,{...command,label:"changed"}),AssistantThreadConflict);
    await createAssistantThread(server.db,owner,{threadId:second,scopeKey:board,label:"Second",requestId:"create-2"});
    await createAssistantThread(server.db,owner,{threadId:globalThread,scopeKey:"global",label:"Global",requestId:"create-3"});
    assert.equal((await listAssistantThreads(server.db,owner,board)).threads.length,2);
    assert.equal((await listAssistantThreads(server.db,owner,"global")).threads.length,1);
    assert.equal((await listAssistantThreads(server.db,viewer,board)).threads.length,0);
    await assert.rejects(()=>listAssistantThreads(server.db,other,board));
    await assert.rejects(()=>readAssistantThread(server.db,other,thread),/THREAD_NOT_FOUND/);
    await assert.rejects(()=>readAssistantThread(server.db,viewer,thread));
    await assert.rejects(()=>listAssistantThreads(server.db,owner,otherBoard));
  });
  await test("fresh account-private global transcript survives restart without entering board lists",async()=>{
    const before=(await listAssistantThreads(server.db,owner,board)).threads;
    const secondGlobal=randomUUID();
    await createAssistantThread(server.db,owner,{threadId:secondGlobal,scopeKey:"global",label:"Independent global",requestId:"global-create-2"});
    const prompt=message(randomUUID(),"Global sentinel",globalThread);
    const answer={...message(randomUUID(),"Global answer",globalThread),role:"assistant"};
    const write={threadId:globalThread,expectedVersion:1,requestId:"global-merge",change:{kind:"merge",messages:[prompt,answer]}};
    const result=await mutateAssistantThread(server.db,owner,write);assert.equal(result.thread.version,2);
    assert.deepEqual(await mutateAssistantThread(server.db,owner,write),{...result,replayed:true});
    await server.close();server=await open();
    const restored=await readAssistantThread(server.db,owner,globalThread);
    assert.equal(restored.thread.scopeKey,"global");assert.deepEqual(restored.messages,[prompt,answer]);
    assert.deepEqual((await listAssistantThreads(server.db,owner,board)).threads,before);
    assert.deepEqual((await readAssistantThread(server.db,owner,secondGlobal)).messages,[]);
    assert.equal((await listAssistantThreads(server.db,owner,"global")).threads.length,2);
    assert.equal((await listAssistantThreads(server.db,other,"global")).threads.length,0);
    await assert.rejects(()=>readAssistantThread(server.db,other,globalThread),/THREAD_NOT_FOUND/);
    await assert.rejects(()=>mutateAssistantThread(server.db,other,{...write,expectedVersion:2,requestId:"global-foreign"}));
    console.log("GLOBAL_THREAD_STORAGE_PASS",JSON.stringify({global:2,board:before.length,restart:true,replay:true,privateAccount:true,otherThreadUnchanged:true}));
  });
  await test("global association CAS survives restart, denies cross-account and removed board access",async()=>{
    const id=randomUUID(),memberThread=randomUUID();
    const create={threadId:id,scopeKey:"global",label:"Associated",requestId:"attach-create",attachedBoardId:board};
    const created=await createAssistantThread(server.db,owner,create);
    assert.equal(created.thread.attachedBoardId,board);
    assert.deepEqual(await createAssistantThread(server.db,owner,create),{...created,replayed:true});
    await assert.rejects(()=>createAssistantThread(server.db,owner,{...create,threadId:randomUUID(),attachedBoardId:otherBoard}));
    await assert.rejects(()=>createAssistantThread(server.db,owner,{...create,threadId:randomUUID(),scopeKey:board}),/INVALID_ATTACHMENT/);
    const detach={threadId:id,expectedVersion:1,requestId:"detach",change:{kind:"attach",boardId:null}};
    await assert.rejects(()=>mutateAssistantThread(server.db,other,detach),/THREAD_NOT_FOUND/);
    await assert.rejects(()=>mutateAssistantThread(server.db,owner,{...detach,threadId:thread,requestId:"board-attach",change:{kind:"attach",boardId:board}}),/INVALID_ATTACHMENT_SCOPE/);
    await server.close();server=await open();
    assert.equal((await readAssistantThread(server.db,owner,id)).thread.attachedBoardId,board);
    assert.equal((await listAssistantThreads(server.db,owner,"global")).threads.find(t=>t.threadId===id).attachedBoardId,board);
    const detached=await mutateAssistantThread(server.db,owner,detach);
    assert.equal(detached.thread.attachedBoardId,null);assert.equal(detached.thread.version,2);
    assert.deepEqual(await mutateAssistantThread(server.db,owner,detach),{...detached,replayed:true});
    await assert.rejects(()=>mutateAssistantThread(server.db,owner,{...detach,requestId:"stale"}),AssistantThreadConflict);
    await createAssistantThread(server.db,viewer,{threadId:memberThread,scopeKey:"global",label:"Viewer associated",requestId:"viewer-create",attachedBoardId:board});
    const member=await server.db.one(app.boardMembers.where({boardId:board,userId:viewer}));
    await server.db.delete(app.boardMembers,member.id).wait({tier:"global"});
    try{
      assert.equal((await readAssistantThread(server.db,viewer,memberThread)).thread.attachedBoardId,board);
      await assert.rejects(()=>mutateAssistantThread(server.db,viewer,{threadId:memberThread,expectedVersion:1,requestId:"denied-attach",change:{kind:"attach",boardId:board}}));
      const removed=await mutateAssistantThread(server.db,viewer,{threadId:memberThread,expectedVersion:1,requestId:"allowed-detach",change:{kind:"attach",boardId:null}});
      assert.equal(removed.thread.attachedBoardId,null);
    }finally{await server.db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"},{id:randomUUID()}).wait({tier:"global"});}
    await server.close();server=await open();
    assert.equal((await readAssistantThread(server.db,owner,id)).thread.attachedBoardId,null);
    assert.equal((await readAssistantThread(server.db,viewer,memberThread)).thread.attachedBoardId,null);
    console.log("GLOBAL_ASSOCIATION_STORAGE_PASS");
  });
  await test("merge is exact-replay safe, versioned and restart durable",async()=>{
    const first=message();
    const command={threadId:thread,expectedVersion:1,requestId:"merge-1",change:{kind:"merge",messages:[first]}};
    assert.equal((await mutateAssistantThread(server.db,owner,command)).thread.version,2);
    assert.equal((await mutateAssistantThread(server.db,owner,command)).replayed,true);
    await assert.rejects(()=>mutateAssistantThread(server.db,owner,{...command,change:{kind:"merge",messages:[message(randomUUID(),"changed")]}}),AssistantThreadConflict);
    await assert.rejects(()=>mutateAssistantThread(server.db,owner,{...command,requestId:"stale",expectedVersion:1}),AssistantThreadConflict);
    const race=await Promise.allSettled(["race-a","race-b"].map(requestId=>mutateAssistantThread(server.db,owner,
      {threadId:thread,expectedVersion:2,requestId,change:{kind:"merge",messages:[message(randomUUID(),requestId)]}})));
    assert.equal(race.filter(r=>r.status==="fulfilled").length,1);
    await server.close();server=await open();
    assert.equal((await readAssistantThread(server.db,owner,thread)).messages.length,2);
  });
  await test("large native tool trace survives the durable transcript without truncation",async()=>{
    const template=JSON.parse(readFileSync(new URL("../../../packages/jazz-schema/canvas-note-templates.json",import.meta.url),"utf8")).rectangle;
    const entities=Array.from({length:501},(_,index)=>{
      const payload=structuredClone(template),id=randomUUID();
      Object.assign(payload,{id,graphUid:board,label:{markdown:"Fixture "+index},content:{markdown:"Synthetic note"}});
      payload.properties.nodePosition.position={x:(index%25)*400,y:Math.floor(index/25)*260};
      return {id,boardId:board,kind:"node",payload,version:1,updatedBy:owner};
    });
    const pages=[entities.slice(0,100),entities.slice(0,500),entities.slice(500)];
    const large={...message(randomUUID(),"",second),role:"assistant",properties:{reasoning:{type:"reasoning",reasoning:pages.map((rows,index)=>({
      type:"tool_call",id:randomUUID(),name:"list_canvas_entities",thought:"",arguments:{input:{limit:index===0?100:500,offset:index===2?500:0}},output:JSON.stringify({board_id:board,entities:rows,next_offset:[100,500,null][index]}),state:"completed",eventMessages:[]
    }))}}};
    assert.ok(Buffer.byteLength(JSON.stringify(large))>768*1024);
    assert.ok(Buffer.byteLength(JSON.stringify(large))<2*1024*1024);
    const command={threadId:second,expectedVersion:1,requestId:"large-trace",change:{kind:"merge",messages:[large]}};
    const result=await mutateAssistantThread(server.db,owner,command);
    assert.deepEqual((await readAssistantThread(server.db,owner,second)).messages,[large]);
    assert.deepEqual(await mutateAssistantThread(server.db,owner,command),{...result,replayed:true});
    const excessive={...large,content:{markdown:"x".repeat(2*1024*1024)}};
    await assert.rejects(()=>mutateAssistantThread(server.db,owner,{...command,expectedVersion:2,requestId:"over-limit",change:{kind:"merge",messages:[excessive]}}),/MESSAGE_TOO_LARGE/);
    assert.equal((await readAssistantThread(server.db,owner,second)).thread.version,2);
  });
  await test("rename/delete are account scoped and tombstones cannot resurrect",async()=>{
    const current=(await readAssistantThread(server.db,owner,thread)).thread;
    await mutateAssistantThread(server.db,owner,{threadId:thread,expectedVersion:current.version,requestId:"rename-1",change:{kind:"rename",label:"Renamed"}});
    const renamed=(await readAssistantThread(server.db,owner,thread)).thread;
    assert.equal(renamed.label,"Renamed");
    await assert.rejects(()=>mutateAssistantThread(server.db,other,{threadId:thread,expectedVersion:renamed.version,requestId:"bad",change:{kind:"delete"}}));
    const deletion={threadId:thread,expectedVersion:renamed.version,requestId:"delete-1",change:{kind:"delete"}};
    const deleted=await mutateAssistantThread(server.db,owner,deletion);
    assert.deepEqual(await mutateAssistantThread(server.db,owner,deletion),{...deleted,replayed:true});
    assert.equal((await readAssistantThread(server.db,owner,second)).thread.label,"Second");
    assert.deepEqual((await readAssistantThread(server.db,owner,thread)).messages,[]);
    await assert.rejects(()=>mutateAssistantThread(server.db,owner,{threadId:thread,expectedVersion:renamed.version+1,requestId:"late",change:{kind:"merge",messages:[message(randomUUID(),"late")]}}));
    await assert.rejects(()=>createAssistantThread(server.db,owner,{threadId:thread,scopeKey:board,label:"Reuse",requestId:"again"}));
  });
}finally{await server.close();await rm(path,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
