import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID as uid} from "node:crypto";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import guestPermissions from "@patchboard/jazz-schema/jazz.permissions.json" with {type:"json"};
import {listAssistantMemory,mutateAssistantMemory,AssistantMemoryConflict} from "../src/assistant-memory.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("raw Jazz policies never expose account-private memory or receipts",()=>{
  for(const policy of [privatePermissions,guestPermissions])for(const table of ["assistantMemoryBuckets","assistantMemoryReceipts"]){
    assert.ok(policy.tables[table]);
    assert.deepEqual(policy.tables[table],policy.tables.assistantChatThreads);
  }
});
test("private memory: both scopes, dedup, capacity, CAS, replay, restart, deletion and isolation",async()=>{
  const path=await mkdtemp(join(tmpdir(),"patchboard-memory-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const owner=uid(),viewer=uid(),outsider=uid(),board=uid(),second=uid(),foreign=uid();
  const id=uid(),globalId=uid();
  const fields={kind:"project",title:"Board fact",summary:"retrieval key",body:"Private original body"};
  const add=(scope,expectedVersion,recordId,fields,requestId=uid())=>({scope,expectedVersion,requestId,change:{kind:"add",id:recordId,fields}});
  const list=(a=owner,b=board)=>listAssistantMemory(server.db,a,b);
  const mutate=(cmd,a=owner,b=board)=>mutateAssistantMemory(server.db,a,b,cmd);
  try{
    for(const [b,a] of [[board,owner],[second,owner],[foreign,outsider]])await server.db.insert(app.boards,{title:"Memory fixture",ownerId:a},{id:b}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
    assert.deepEqual((await list()).board,{version:0,records:[]});
    const command=add("board",0,id,fields,"board-create");
    const saved=await mutate(command);assert.equal(saved.ok,true);assert.equal(saved.version,1);assert.equal(saved.recordId,id);
    assert.deepEqual(await mutate(command),{...saved,replayed:true});
    const duplicate=await mutate(add("board",1,uid(),{...fields,body:" private   ORIGINAL body "},"same-fact"));
    assert.equal(duplicate.version,1);assert.equal(duplicate.recordId,id);assert.deepEqual(duplicate.records,saved.records);
    const global=await mutate(add("global",0,globalId,{...fields,title:"Global fact",body:"Private global fact"},"global-create"));
    assert.equal(global.version,1);
    assert.deepEqual((await list(owner,second)).board,{version:0,records:[]});
    assert.deepEqual((await list(owner,second)).global.records,global.records);
    assert.deepEqual((await list(viewer)).board,{version:0,records:[]});
    assert.deepEqual((await list(viewer)).global,{version:0,records:[]});
    await assert.rejects(()=>list(outsider));
    await assert.rejects(()=>list(owner,foreign));
    const viewerFact=await mutate(add("board",0,uid(),{...fields,body:"Viewer private fact"}),viewer);
    assert.equal(viewerFact.ok,true);assert.equal(viewerFact.version,1);
    assert.deepEqual((await list()).board.records,saved.records);
    const before=await list();
    const update={scope:"board",expectedVersion:1,requestId:"correct",change:{kind:"update",id,fields:{body:"Corrected body",summary:"Corrected key"}}};
    const over=await mutate(add("board",1,uid(),{...fields,body:"x".repeat(4000)}));
    assert.equal(over.ok,false);assert.equal(over.reason,"over_cap");assert.deepEqual(await list(),before);
    const wrong={scope:"board",expectedVersion:1,requestId:uid(),change:{kind:"delete",id}};
    assert.deepEqual(await mutate(wrong,viewer),{ok:false,reason:"not_found"});
    assert.deepEqual(await list(),before);
    await assert.rejects(()=>mutate({...command,change:{...command.change,fields:{...fields,body:"Changed"}}}),AssistantMemoryConflict);
    await assert.rejects(()=>mutate({...update,expectedVersion:0}),/STALE_STATE/);
    const corrected=await mutate(update);assert.equal(corrected.version,2);assert.equal(corrected.records[0].id,id);
    assert.equal(corrected.records[0].createdAt,saved.records[0].createdAt);assert.equal(corrected.records[0].body,"Corrected body");
    assert.deepEqual(await mutate(update),{...corrected,replayed:true});
    await assert.rejects(()=>mutate(command),/RECEIPT_STALE/);
    await server.close();server=await open();
    assert.deepEqual((await list()).board,{version:2,records:corrected.records});
    assert.deepEqual((await list(owner,second)).global.records,global.records);
    const deletion={scope:"board",expectedVersion:2,requestId:"delete",change:{kind:"delete",id}};
    const removed=await mutate(deletion);assert.equal(removed.version,3);assert.deepEqual(removed.records,[]);
    assert.deepEqual(await mutate(deletion),{...removed,replayed:true});
    assert.deepEqual((await list()).board,{version:3,records:[]});
    assert.deepEqual((await list(viewer)).board.records,viewerFact.records);
    const receipts=await server.db.all(app.assistantMemoryReceipts.where({accountId:owner}));
    assert.ok(receipts.length>=5);assert.ok(!JSON.stringify(receipts).includes("Private original body"));assert.ok(!JSON.stringify(receipts).includes("Corrected body"));
    const race=await Promise.allSettled([add("board",3,uid(),{...fields,body:"First"}),add("board",3,uid(),{...fields,body:"Second"})].map(c=>mutate(c)));
    assert.equal(race.filter(r=>r.status==="fulfilled").length,1);
    assert.equal((await list()).board.version,4);assert.equal((await list()).board.records.length,1);
    await assert.rejects(()=>mutate(add("global",1,uid(),{...fields,body:"Not authorized"}),owner,foreign));
    assert.deepEqual((await list()).global.records,global.records);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
