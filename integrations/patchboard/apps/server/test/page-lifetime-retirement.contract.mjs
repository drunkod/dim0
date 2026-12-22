// Run in a fresh process with Node 24 and --experimental-transform-types.
// Real service functions, synthetic transaction + query API. Not native Jazz or OAuth.
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {createHash} from "node:crypto";

const zProxy = 'const z = new Proxy(()=>z,{apply:()=>z,get:(_,k)=>k==="parse"?v=>v:k==="safeParse"?v=>({success:true,data:v}):z});';
const failures = 'export class PersistedWriteRejectedError extends Error {};export class WriteWaitTimeoutError extends Error {}';
const identity = 'export const uuidFromHash=(...p)=>p.join(":"); export class CanvasPatchRequestConflict extends Error {};export class CanvasPatchCommitUnknown extends Error {}';
const modules = {
  "zod": zProxy+"export {z};",
  "jazz-tools": failures,
  "@patchboard/jazz-schema": 'export const app=new Proxy({},{get:(_,table)=>({table,where:filter=>({table,filter,limit(){return this;}})})});',
  "./historical-note-revision-retention.ts": "export const retireHistoricalImports=async()=>{};",
  "./canvas-commit-identity.ts": identity, "./canvas-versioned-patch.ts": identity,
  "./jazz-document-quota.ts": "export const assertNewNodeWithinQuota=()=>{};",
  "../../../packages/jazz-schema/document-plan-limit.ts": "export const jazzQuotaNodeType=()=>null;",
  "./canvas-batch-command.ts": zProxy+'export const batchEntityMetadata=z,batchRequestId=z,batchTarget=z;export const canonicalBatchTargets=t=>t;export const canvasBatchIdentity=(...p)=>({receiptId:"subtree",fingerprint:JSON.stringify(p)});',
};
registerHooks({resolve(spec,ctx,next) {
  if(Object.hasOwn(modules,spec))return {url:"data:text/javascript,"+encodeURIComponent(modules[spec]),shortCircuit:true};
  if(spec==="@patchboard/jazz-schema/canvas-folder-limits.json"||spec==="@patchboard/jazz-schema/canvas-note-templates.json")
    return {url:"data:application/json,"+encodeURIComponent("{}"),shortCircuit:true};
  return next(spec,ctx);
}});
const {retirePageLifetimes}=await import("../src/page-lifetime-retirement.ts");
const {deleteCanvasEntity,updateCanvasEntity,createCanvasEntity}=await import("../src/canvas-entity-service.ts");
const {deleteSheetSubtree}=await import("../src/canvas-sheet-subtree.ts");
const {deletePrivateBoard}=await import("../src/board-deletion.ts");
const {migrateLegacyCanvasNotes}=await import("../src/legacy-note-migration.ts");
const {restoreLatestNoteRevision}=await import("../src/canvas-note-revisions.ts");
const id=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
const B=id(1), P=id(2), OWNER=id(3), OTHER=id(4), B2=id(5);
const lifetime=(n,b=B,p=P)=>({id:id(n),boardId:b,configEntityId:p,lifetimeId:id(n+90),active:true});
const node=(n=P,style="rectangle")=>({id:n,boardId:B,kind:"node",payload:{id:n,graphUid:B,type:"note",style:{type:style},version:1},version:1,updatedBy:OWNER,deleted:false});
function harness(rows={}){
  let dbState={boards:[{id:B,ownerId:OWNER}],canvasEntities:[node()],pageConfigLifetimes:[lifetime(7),lifetime(8,B2)],...rows};
  let activeTx=null;const reads=[];
  const db={async serializableTransaction(run){
    const working=structuredClone(dbState), table=t=>(working[t]??=[]);
    activeTx={
      async all({table:t,filter}){return table(t).filter(r=>Object.entries(filter).every(([k,v])=>r[k]===v));},
      async one(q){return (await this.all(q))[0]??null;},
      update({table:t},key,patch){const r=table(t).find(r=>r.id===key);assert.ok(r);Object.assign(r,patch);},
      delete({table:t},key){working[t]=table(t).filter(r=>r.id!==key);},
      insert({table:t},row,{id}){assert.ok(!table(t).some(r=>r.id===id));table(t).push({...row,id});},
    };
    try {const value=await run(activeTx); dbState=working;return {value,wait:async()=>{}};}finally{activeTx=null;}
  }};
  const port={
    async listActive(tx,s){assert.equal(tx,activeTx);reads.push(s);
      return tx.all({table:"pageConfigLifetimes",filter:{active:true,boardId:s.boardId,...(s.kind==="config"?{configEntityId:s.configEntityId}:{})}});
    },
    setInactive(tx,id){assert.equal(tx,activeTx);tx.update({table:"pageConfigLifetimes"},id,{active:false});}
  };
  return {db,port,reads,state:()=>dbState};
}
const del=(h,port,actorId=OWNER)=>deleteCanvasEntity(h.db,{boardId:B,actorId,id:P.replaceAll("-",""),expectedVersion:1},port);
test("eligible note tombstone retires canonical UUID and leaves other board untouched",async()=>{
  const h=harness();await del(h,h.port);assert.equal(h.state().canvasEntities[0].deleted,true);
  assert.deepEqual(h.reads,[{kind:"config",boardId:B,configEntityId:P}]);assert.deepEqual(h.state().pageConfigLifetimes.map(x=>x.active),[false,true]);
});
test("physical delete with no history also retires; disabled wiring keeps existing behavior",async()=>{
  for(const enabled of [false,true]){const h=harness({canvasEntities:[node(P,"widget")]});await del(h,enabled?h.port:undefined);
    assert.deepEqual(h.state().canvasEntities,[]);assert.equal(h.state().pageConfigLifetimes[0].active,!enabled);}
});
test("denied or stale delete never retires; untracked delete never mints",async()=>{
  const h=harness();await assert.rejects(del(h,h.port,OTHER));await assert.rejects(deleteCanvasEntity(h.db,{boardId:B,actorId:OWNER,id:P,expectedVersion:3},h.port));
  assert.equal(h.reads.length,0);const h2=harness({pageConfigLifetimes:[]});await del(h2,h2.port);assert.deepEqual(h2.state().pageConfigLifetimes,[]);
});
test("wrong scope, duplicate active rows or store failure abort caller mutation",async()=>{
  for(const bad of ["duplicate","foreign","failure"]){
    const h=harness();const prior=structuredClone(h.state());const port={...h.port,async listActive(tx,s){
      if(bad==="failure")throw Error("injected");const out=await h.port.listActive(tx,s);
      return [...out,bad==="foreign"?lifetime(9,B2):lifetime(9)];}};
    await assert.rejects(del(h,port));assert.deepEqual(h.state(),prior);
  }
});
test("subtree hook uses actual deletion set; replay is not a second retirement",async()=>{
  const sheet=node(P,"sheet");const child=node(id(10),"sheet");child.payload.sheetParentId=P;
  const h=harness({canvasEntities:[sheet,child],pageConfigLifetimes:[lifetime(7),lifetime(8,B,child.id),lifetime(9,B2)]});
  const input={root_id:P,request_id:"op",entities:[sheet,child].map(r=>({entity_id:r.id,expected_version:1}))};
  const go=()=>deleteSheetSubtree(h.db,B,OWNER,input,{pageLifetimes:h.port});await go();assert.deepEqual(h.state().pageConfigLifetimes.map(r=>r.active),[false,false,true]);
  assert.equal((await go()).replayed,true);assert.equal(h.reads.length,2);
});
test("only owner's first board tombstone retires board-scoped rows",async()=>{
  const h=harness();const go=actorId=>deletePrivateBoard(h.db,{boardId:B,actorId,requestId:"req"},0,h.port);
  await assert.rejects(go(OTHER));assert.equal(h.reads.length,0);await go(OWNER);assert.equal((await go(OWNER)).replayed,true);
  assert.deepEqual(h.reads,[{kind:"board",boardId:B}]);assert.deepEqual(h.state().pageConfigLifetimes.map(r=>r.active),[false,true]);
});
function hash(value){return createHash("sha256").update(JSON.stringify(value,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)).digest("hex");}
test("legacy rollback retires only on exact confirmed execution, not plans or changed target",async()=>{
  const shape={id:P,boardId:B,kind:"note",text:"demo",x:1,y:2,width:3,height:4,fill:"red",zIndex:0,authorId:null,authorName:null};
  const snap={sourceTable:"shapes",...shape};const canvas=node();const ledger={id:P,boardId:B,canvasId:P,state:"imported",sourceSnapshot:snap,sourceHash:hash(snap),sourceReceiptIds:[],initialPayloadHash:hash(canvas.payload),migratedBy:OWNER};
  for(const changed of [false,true]){const h=harness({shapes:[shape],legacyCanvasNoteMigrations:[ledger],canvasEntities:[{...canvas,version:changed?2:1}]});
    const go=(mode,expectedPlanHash)=>migrateLegacyCanvasNotes(h.db,{boardId:B,actorId:OWNER,mode,expectedPlanHash},h.port);
    const plan=await go("rollback-plan");assert.equal(h.reads.length,0);await assert.rejects(go("rollback","stale"));assert.equal(h.reads.length,0);
    const out=await go("rollback",plan.planHash);assert.equal(out.removed,changed?0:1);assert.equal(h.state().pageConfigLifetimes[0].active,changed);assert.equal(h.state().pageConfigLifetimes[1].active,true);
  }
});
test("a second retirement does not rotate or revive an already retired lifetime",async()=>{
  const h=harness();await h.db.serializableTransaction(async tx=>{const s={kind:"config",boardId:B,configEntityId:P};await retirePageLifetimes(tx,h.port,s);await retirePageLifetimes(tx,h.port,s);});
  assert.deepEqual(h.state().pageConfigLifetimes[0],{...lifetime(7),active:false});
});
test("edit and live revision restore preserve active lifetime; restore of deleted or recreated ID cannot reactivate it",async()=>{
  const edited=harness();await updateCanvasEntity(edited.db,{boardId:B,actorId:OWNER,id:P,expectedVersion:1,payload:{...node().payload,title:"edit"}});
  const restore=h=>restoreLatestNoteRevision(h.db,{boardId:B,actorId:OWNER,id:P,expectedVersion:2,requestId:"restore"});
  await restore(edited);assert.deepEqual(edited.state().pageConfigLifetimes[0],lifetime(7));
  const revived=harness();await del(revived,revived.port);await restore(revived);
  assert.equal(revived.state().canvasEntities[0].deleted,false);assert.deepEqual(revived.state().pageConfigLifetimes[0],{...lifetime(7),active:false});
  const recreated=harness();await del(recreated,recreated.port);
  await createCanvasEntity(recreated.db,{boardId:B,actorId:OWNER,kind:"node",payload:node().payload});
  assert.equal(recreated.state().canvasEntities[0].deleted,false);assert.deepEqual(recreated.state().pageConfigLifetimes[0],{...lifetime(7),active:false});
});
