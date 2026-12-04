import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {canvasDocumentIdentity,writeCanvasDocument} from "../src/canvas-document.ts";
import {JazzDocumentQuotaReached} from "../src/jazz-document-quota.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("two actors competing for the last Free document slot commit exactly once",{timeout:90000},async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-wave70-document-race-"));
  const flags={VITE_BILLING_ENABLED:"1",PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED:"1",STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",STRIPE_PRICE_BASIC_MONTHLY:"price_basic",STRIPE_PRICE_PLUS_MONTHLY:"price_plus",APP_BASE_URL:"https://fixture.invalid"};
  const old=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]));Object.assign(process.env,flags);
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server;
  try{
    server=await open();
    const board=uid(),a=uid(),b=uid();
    const make=()=>{const id=uid();return {id,request_id:uid(),title:id,markdown:"fixture text",pages:1,expected_version:0,x:0,y:0,parent_id:null}};
    const write=(actor,cmd)=>writeCanvasDocument(server.db,board,actor,cmd);
    await server.db.insert(app.boards,{ownerId:a,title:"Last slot"},{id:board}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId:board,userId:b,role:"editor"}).wait({tier:"global"});
    await write(a,make());await write(a,make());
    const candidates=[{actor:a,cmd:make()},{actor:b,cmd:make()}];
    const results=await Promise.allSettled(candidates.map(x=>write(x.actor,x.cmd)));
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    const win=results.findIndex(r=>r.status==="fulfilled"),lose=1-win;
    const winner=candidates[win],loser=candidates[lose],first=results[win].value;
    assert.equal(first.replayed,false);
    const loserId=canvasDocumentIdentity(board,loser.actor,loser.cmd).receiptId;
    const verify=async()=>{
      assert.equal((await server.db.all(app.canvasEntities.where({boardId:board,kind:"node",deleted:false}))).length,3);
      assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId:board}))).length,3);
      assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId:board}))).length,3);
      assert.equal(await server.db.one(app.canvasEntities.where({id:loser.cmd.id})),null);
      assert.equal(await server.db.one(app.canvasBatchReceipts.where({id:loserId})),null);
      assert.equal((await server.db.one(app.canvasEntities.where({id:winner.cmd.id}))).updatedBy,winner.actor);
      assert.equal((await server.db.one(app.boards.where({id:board}))).documentQuotaVersion,4);
      assert.deepEqual(await write(winner.actor,winner.cmd),{...first,replayed:true});
      await assert.rejects(write(loser.actor,loser.cmd),JazzDocumentQuotaReached);
    };
    await verify();await server.close();server=await open();await verify();
    console.log("WAVE70_LAST_DOCUMENT_SLOT_PASS",JSON.stringify({board,committed:1,refused:1,count:3,receipt:first.receiptId,restart:true}));
  }finally{if(server)await server.close();for(const k of Object.keys(flags)){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}await rm(path,{recursive:true,force:true})}
});
