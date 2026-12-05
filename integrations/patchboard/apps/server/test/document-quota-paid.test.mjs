import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {writeCanvasDocument} from "../src/canvas-document.ts";
import {JazzDocumentQuotaReached} from "../src/jazz-document-quota.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("Basic 10 and Plus 25 documents per board: boundary, replacement, replay and restart",{timeout:90000},async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave70-paid-documents-"));
  const flags={VITE_BILLING_ENABLED:"1",PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED:"1",STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",STRIPE_PRICE_BASIC_MONTHLY:"price_basic",STRIPE_PRICE_PLUS_MONTHLY:"price_plus",APP_BASE_URL:"https://fixture.invalid"};
  const old=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]));Object.assign(process.env,flags);
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server;
  try{
    server=await open();
    const cases=[];
    for(const [plan,limit] of [["basic",10],["plus",25]]){
      const actor=uid(),board=uid();
      await server.db.insert(app.accountBillingStates,{accountId:actor,plan,status:"active"},{id:actor}).wait({tier:"global"});
      await server.db.insert(app.boards,{ownerId:actor,title:plan},{id:board}).wait({tier:"global"});
      const make=()=>{const id=uid();return {id,request_id:uid(),title:id,markdown:"fixture text",pages:1,expected_version:0,x:0,y:0,parent_id:null}};
      const write=cmd=>writeCanvasDocument(server.db,board,actor,cmd);
      const cmds=Array.from({length:limit},make);
      for(const cmd of cmds){const result=await write(cmd);assert.equal(result.version,1);assert.equal(result.replayed,false)}
      const excess=make();
      const last=await write(cmds.at(-1));assert.equal(last.replayed,true);assert.equal(last.version,1);
      await assert.rejects(write(excess),JazzDocumentQuotaReached);
      const {x,y,parent_id,...first}=cmds[0];
      const replacement={...first,request_id:uid(),expected_version:1,markdown:"updated"};
      const replaced=await write(replacement);assert.equal(replaced.version,2);assert.equal((await write(replacement)).receiptId,replaced.receiptId);
      assert.equal((await server.db.all(app.canvasEntities.where({boardId:board,kind:"node",deleted:false}))).length,limit);
      assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId:board}))).length,limit);
      assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId:board}))).length,limit+1);
      assert.equal((await server.db.one(app.boards.where({id:board}))).documentQuotaVersion,limit+1);
      cases.push({actor,board,limit,excess,last:cmds.at(-1),receipt:last.receiptId,replacement,replaced});
    }
    await server.close();server=await open();
    for(const c of cases){
      const write=cmd=>writeCanvasDocument(server.db,c.board,c.actor,cmd);
      await assert.rejects(write(c.excess),JazzDocumentQuotaReached);
      assert.equal((await write(c.last)).receiptId,c.receipt);
      assert.deepEqual(await write(c.replacement),{...c.replaced,replayed:true});
      assert.equal((await server.db.all(app.canvasEntities.where({boardId:c.board,kind:"node",deleted:false}))).length,c.limit);
      assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId:c.board}))).length,c.limit+1);
    }
    console.log("WAVE70_PAID_DOCUMENT_BOUNDARIES_PASS",JSON.stringify({basic:10,plus:25,exactReplay:true,replacement:true,restart:true}));
  }finally{if(server)await server.close();for(const k of Object.keys(flags)){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}await rm(path,{recursive:true,force:true})}
});
