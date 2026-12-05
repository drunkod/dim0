import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createCanvasEntity,updateCanvasEntity,deleteCanvasEntity,CanvasConflict,CanvasPermissionDenied} from "../src/canvas-entity-service.ts";
import {createTypedCanvasNote} from "../src/canvas-note-create.ts";
import {adoptCapturedBoard} from "../src/board-adoption.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {jazzNodeLimit,jazzQuotaNodeType} from "../../../packages/jazz-schema/document-plan-limit.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const applet='<Widget state={{ count: 0 }} persist><div>{count}</div></Widget>';
const flags={VITE_BILLING_ENABLED:"1",PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED:"1",STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",STRIPE_PRICE_BASIC_MONTHLY:"price_basic",STRIPE_PRICE_PLUS_MONTHLY:"price_plus",APP_BASE_URL:"https://fixture.invalid"};
const payload=(board,type,id=uid())=>({id,graphUid:board,type:"note",version:1,style:{type},label:{markdown:id},content:{markdown:type==="applet"?applet:"fixture"},properties:{nodePosition:{type:"position",position:{x:0,y:0}}}});
test("paid node quotas: all plan boundaries, canonical style, separate legacy count, transitions, replay and restart",{timeout:90000},async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave71-node-quota-"));
  const old=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]));Object.assign(process.env,flags);
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server;
  try{
    server=await open();
    const counts=async(board,type)=>(await server.db.all(app.canvasEntities.where({boardId:board,kind:"node",deleted:false}))).filter(r=>jazzQuotaNodeType(r.kind,r.payload)===type).length;
    const cases=[];
    for(const [plan,aLimit,sLimit] of [["free",10,30],["basic",20,60],["plus",100,300]]){
      const actor=uid(),board=uid(),viewer=uid();
      await server.db.insert(app.accountBillingStates,{accountId:actor,plan,status:"active"},{id:actor}).wait({tier:"global"});
      await server.db.insert(app.boards,{ownerId:actor,title:plan},{id:board}).wait({tier:"global"});
      await server.db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"}).wait({tier:"global"});
      assert.equal(jazzNodeLimit("applet",plan,true),aLimit);assert.equal(jazzNodeLimit("code-sandbox",plan,true),sLimit);
      const folder=payload(board,"folder");const ordinary=payload(board,"rectangle");
      // Seed historical rows in one disposable transaction, not hundreds of
      // identical transport calls. The final permitted allocation and denial
      // exercise the real production services.
      const seeded=await server.db.serializableTransaction(async tx=>{
        const seed=p=>tx.insert(app.canvasEntities,{boardId:board,kind:"node",payload:p,version:1,updatedBy:actor},{id:p.id});
        seed(folder);seed(ordinary);
        for(let i=0;i<aLimit-1;i++)seed({...payload(board,"applet"),...(i===0?{parentId:folder.id}:{})});
        for(let i=0;i<sLimit-1;i++)seed(payload(board,"code-sandbox"));
        for(let i=0;i<aLimit;i++)seed(payload(board,"mini-app"));
      });await seeded.wait({timeoutMs:10000});
      const write=(p,who=actor)=>createCanvasEntity(server.db,{boardId:board,actorId:who,kind:"node",payload:p});
      const input={id:uid(),title:"Applet boundary",note_type:"applet",markdown:applet,x:0,y:0};
      const appletCreated=await createTypedCanvasNote(server.db,board,actor,input);
      assert.equal(appletCreated.version,1);assert.equal(await counts(board,"applet"),aLimit);
      const sandbox=payload(board,"code-sandbox");const sandboxCreated=await write(sandbox);
      assert.equal(sandboxCreated.version,1);assert.equal(await counts(board,"code-sandbox"),sLimit);
      assert.equal(await counts(board,"mini-app"),aLimit);
      const before=await server.db.one(app.boards.where({id:board}));assert.equal(before.documentQuotaVersion,3);
      await assert.rejects(createTypedCanvasNote(server.db,board,actor,{...input,id:uid()}),/APPLET_LIMIT_REACHED/);
      await assert.rejects(write(payload(board,"code-sandbox")),/CODE_SANDBOX_LIMIT_REACHED/);
      await assert.rejects(write(payload(board,"mini-app")),/MINI_APP_LIMIT_REACHED/);
      await assert.rejects(write(payload(board,"applet"),viewer),CanvasPermissionDenied);
      await assert.rejects(write(sandbox),CanvasConflict);
      await assert.rejects(updateCanvasEntity(server.db,{boardId:board,actorId:actor,id:ordinary.id,expectedVersion:1,payload:{...ordinary,style:{type:"applet"}}}),/APPLET_LIMIT_REACHED/);
      assert.deepEqual(await server.db.one(app.boards.where({id:board})),before);
      const changed=await updateCanvasEntity(server.db,{boardId:board,actorId:actor,id:sandbox.id,expectedVersion:1,payload:{...sandboxCreated.payload,version:2,label:{markdown:"Updated sandbox"}}});
      assert.equal(changed.version,2);
      const patch={boardId:board,actorId:actor,id:appletCreated.id,expectedVersion:1,requestId:uid(),patch:{label_markdown:"Updated applet"}};
      const applied=await patchCanvasMarkdown(server.db,patch);assert.equal(applied.version,2);
      assert.deepEqual(await patchCanvasMarkdown(server.db,patch),{...applied,replayed:true});
      assert.deepEqual(await server.db.one(app.boards.where({id:board})),before);
      await deleteCanvasEntity(server.db,{boardId:board,actorId:actor,id:sandbox.id,expectedVersion:2});
      const replacement=payload(board,"code-sandbox");await write(replacement);assert.equal(await counts(board,"code-sandbox"),sLimit);
      assert.equal((await server.db.one(app.boards.where({id:board}))).documentQuotaVersion,4);
      cases.push({board,actor,aLimit,sLimit,patch,applied,replacement});
    }
    const actor=uid(),board=uid(),makeAdoption=(id,n)=>({boardId:id,actorId:actor,title:"Adoption",requestId:uid(),capturedSeq:0,entities:Array.from({length:n},()=>({kind:"node",payload:payload(id,"applet")}))});
    const excess=makeAdoption(uid(),11);
    await assert.rejects(adoptCapturedBoard(server.db,excess),/APPLET_LIMIT_REACHED/);
    assert.equal(await server.db.one(app.boards.where({id:excess.boardId})),null);
    assert.equal(await server.db.one(app.boardAdoptionReceipts.where({id:excess.boardId})),null);
    const adopt=makeAdoption(board,10);const first=await adoptCapturedBoard(server.db,adopt);
    assert.deepEqual(await adoptCapturedBoard(server.db,adopt),{...first,replayed:true});
    await server.close();server=await open();
    for(const c of cases){
      assert.equal(await counts(c.board,"applet"),c.aLimit);assert.equal(await counts(c.board,"code-sandbox"),c.sLimit);assert.equal(await counts(c.board,"mini-app"),c.aLimit);
      assert.deepEqual(await patchCanvasMarkdown(server.db,c.patch),{...c.applied,replayed:true});
      await assert.rejects(createCanvasEntity(server.db,{boardId:c.board,actorId:c.actor,kind:"node",payload:payload(c.board,"code-sandbox")}),/CODE_SANDBOX_LIMIT_REACHED/);
    }
    assert.deepEqual(await adoptCapturedBoard(server.db,adopt),{...first,replayed:true});
    process.env.VITE_BILLING_ENABLED="0";
    const c=cases[0];
    for(const type of ["applet","code-sandbox","mini-app"]){
      assert.equal(jazzNodeLimit(type,"free",false),null);
      await createCanvasEntity(server.db,{boardId:c.board,actorId:c.actor,kind:"node",payload:payload(c.board,type)});
      assert.equal(await counts(c.board,type),(type==="code-sandbox"?c.sLimit:c.aLimit)+1);
    }
    console.log("WAVE71_PAID_NODE_QUOTA_PASS",JSON.stringify({applet:[10,20,100],sandbox:[30,60,300],legacySeparate:true,oss:true,restart:true,adoptionReplay:true}));
  }finally{if(server)await server.close();for(const k of Object.keys(flags)){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}await rm(path,{recursive:true,force:true})}
});
test("distinct actors race for final applet and sandbox slots; losing IDs stay absent",{timeout:90000},async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave71-node-race-"));
  const old=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]));Object.assign(process.env,flags);
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server;
  try{
    server=await open();const cases=[];
    for(const [type,limit] of [["applet",10],["code-sandbox",30]]){
      const board=uid(),a=uid(),b=uid();
      await server.db.insert(app.boards,{ownerId:a,title:type},{id:board}).wait({tier:"global"});
      await server.db.insert(app.boardMembers,{boardId:board,userId:b,role:"editor"}).wait({tier:"global"});
      const seeded=await server.db.serializableTransaction(async tx=>{for(let i=0;i<limit-1;i++){const p=payload(board,type);tx.insert(app.canvasEntities,{boardId:board,kind:"node",payload:p,version:1,updatedBy:a},{id:p.id})}});await seeded.wait({timeoutMs:10000});
      const commands=[a,b].map(actorId=>({boardId:board,actorId,kind:"node",payload:payload(board,type)}));
      const results=await Promise.allSettled(commands.map(cmd=>createCanvasEntity(server.db,cmd)));
      assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
      const win=results.findIndex(r=>r.status==="fulfilled"),lose=1-win;
      cases.push({board,type,limit,winner:commands[win],loser:commands[lose]});
    }
    const verify=async c=>{
      assert.equal((await server.db.all(app.canvasEntities.where({boardId:c.board,kind:"node",deleted:false}))).length,c.limit);
      assert.equal((await server.db.one(app.boards.where({id:c.board}))).documentQuotaVersion,2);
      assert.equal(await server.db.one(app.canvasEntities.where({id:c.loser.payload.id})),null);
      assert.equal((await server.db.one(app.canvasEntities.where({id:c.winner.payload.id}))).updatedBy,c.winner.actorId);
      await assert.rejects(createCanvasEntity(server.db,c.winner),CanvasConflict);
      await assert.rejects(createCanvasEntity(server.db,c.loser),new RegExp(c.type.toUpperCase().replace("-","_")+"_LIMIT_REACHED"));
    };
    for(const c of cases)await verify(c);
    await server.close();server=await open();
    for(const c of cases)await verify(c);
    console.log("WAVE71_LAST_NODE_SLOT_PASS",JSON.stringify({types:cases.map(c=>c.type),oneEach:true,losersAbsent:true,restart:true}));
  }finally{if(server)await server.close();for(const k of Object.keys(flags)){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}await rm(path,{recursive:true,force:true})}
});
