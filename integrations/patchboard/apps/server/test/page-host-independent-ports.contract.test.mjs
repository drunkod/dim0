// Run from the repository root with Node 24:
// node --experimental-transform-types --test integrations/patchboard/apps/server/test/page-host-independent-ports.contract.test.mjs
// Exercises actual factories and Board deletion with synthetic dependencies only.
import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

const zod = 'const z=new Proxy(()=>z,{apply:()=>z,get:(_,k)=>k==="safeParse"?v=>({success:true,data:v}):k==="ZodError"?class ZodError extends Error{}:z});export {z};';
const errors = 'export class CanvasConflict extends Error{};export class CanvasHierarchyConflict extends Error{};export class CanvasInvalid extends Error{};export class CanvasPermissionDenied extends Error{};export const canvasEntityIdPattern=/./;';
const modules = {
  "zod":zod,
  "jazz-tools":'export class WriteWaitTimeoutError extends Error{};export class PersistedWriteRejectedError extends Error{}',
  "@patchboard/jazz-schema":'export const app=new Proxy({},{get:(_,table)=>({table,where:filter=>({table,filter})})});',
  "../canvas-entity-service.ts":errors, "./canvas-entity-service.ts":errors,
  "../canvas-commit-identity.ts":'export class CanvasPatchCommitUnknown extends Error{}',
  "../canvas-versioned-patch.ts":'export class CanvasPatchRequestConflict extends Error{}',
  "./canvas-versioned-patch.ts":'export class CanvasPatchCommitUnknown extends Error{}',
  "./canonical-page.ts":'export class PageCanonicalUnavailable extends Error{}',
  "./personal-page-binding.ts":'export class PageLifetimeUnavailable extends Error{}',
  "./historical-note-revision-retention.ts":'export const retireHistoricalImports=async()=>{}',
};
const hooks=registerHooks({resolve(spec,context,next){
  return Object.hasOwn(modules,spec) ? {url:"data:text/javascript,"+encodeURIComponent(modules[spec]),shortCircuit:true} : next(spec,context);
}});
let createBoardPageFirstCreateEntry, BOARD_PAGE_FIRST_CREATE_PATH, createJazzPageLifetimeRetirementStore, retirePageLifetimes, deletePrivateBoard;
try {
  ({createBoardPageFirstCreateEntry,BOARD_PAGE_FIRST_CREATE_PATH}=await import("../src/community-view/personal-page-board-first-create-entry.ts"));
  ({createJazzPageLifetimeRetirementStore,retirePageLifetimes}=await import("../src/page-lifetime-retirement.ts"));
  ({deletePrivateBoard}=await import("../src/board-deletion.ts"));
} finally {
  hooks.deregister();
}
test("loader hook is deregistered after fixture imports",()=>{
  assert.equal(import.meta.resolve("../canvas-entity-service.ts"),new URL("../canvas-entity-service.ts",import.meta.url).href);
});
const boardId="fc1ca26a-4e76-47d0-81d1-1b9ed7d1c848", accountId="91b1719b-c5c7-4e51-8083-8d3b23143ee2";
const origin="https://board.example", scope={accountId,boardId,layerId:null};
const receipt={kind:"historical_commit",receiptId:"receipt",pageId:"page",bornLifetimeId:"lifetime",replayed:false};
const req=()=>new Request(origin+BOARD_PAGE_FIRST_CREATE_PATH,{method:"POST",headers:{origin,"content-type":"application/json","x-expected-account-id":accountId},body:JSON.stringify({board_id:boardId,layer_id:null,markdown:"{}",request_id:"req"})});

function boardFixture(){
  const rows={boards:[{id:boardId,ownerId:accountId}],pageConfigLifetimes:[{id:"row",boardId,configEntityId:"page",lifetimeId:"life",active:true}]};
  let txUsed;
  const db={async serializableTransaction(run){
    const tx={async all({table,filter}){return (rows[table]??[]).filter(row=>Object.entries(filter).every(([k,v])=>row[k]===v));},
      async one(q){return (await this.all(q))[0]??null;},
      update({table},id,change){Object.assign(rows[table].find(row=>row.id===id),change);},
      delete({table},id){rows[table]=(rows[table]??[]).filter(row=>row.id!==id);},
      insert({table},row,{id}){(rows[table]??=[]).push({...row,id});}};
    txUsed=tx; return {value:await run(tx),wait:async()=>{}};
  }};
  return {db,rows,tx:()=>txUsed};
}
const remove=(h,port)=>deletePrivateBoard(h.db,{boardId,actorId:accountId,requestId:"delete"},0,port);

test("absent and explicitly off ports preserve ordinary Board deletion",async()=>{
  for(const options of [undefined,{enabled:false,publicOrigin:origin,birth:()=>assert.fail()}]){
    assert.equal(createBoardPageFirstCreateEntry(options),undefined);
    const port=createJazzPageLifetimeRetirementStore(options);
    assert.equal(port,undefined);
    const h=boardFixture(); assert.equal((await remove(h,port)).deleted,true);
    assert.equal(h.rows.boards.length,0); assert.equal(h.rows.boardDeletionReceipts.length,1);
    assert.equal(h.rows.pageConfigLifetimes[0].active,true);
  }
});

test("retirement replay returns the same Board receipt without re-retiring or waiting again",async()=>{
  const otherBoard="7ec047b2-416f-4f16-99ec-4ecf7f3fef77";
  const unrelatedBoard={id:otherBoard,ownerId:accountId};
  const unrelatedLife={id:"life-other",boardId:otherBoard,configEntityId:"page-other",lifetimeId:"other",active:true};
  const ownActive=[
    {id:"life-a",boardId,configEntityId:"page-a",lifetimeId:"one",active:true},
    {id:"life-b",boardId,configEntityId:"page-b",lifetimeId:"two",active:true},
  ];
  const ownInactive={id:"retired",boardId,configEntityId:"past-page",lifetimeId:"past",active:false};
  const rows=structuredClone({
    boards:[{id:boardId,ownerId:accountId},unrelatedBoard],
    pageConfigLifetimes:[...ownActive,ownInactive,unrelatedLife],
    boardMembers:[{id:"unrelated-member",boardId:otherBoard}],
    boardDeletionReceipts:[{id:otherBoard,boardId:otherBoard,actorId:accountId,requestId:"unrelated"}],
  });
  const unrelated=()=>structuredClone({
    boards:rows.boards.filter(row=>row.id===otherBoard),
    lifetime:rows.pageConfigLifetimes.filter(row=>row.boardId===otherBoard),
    member:rows.boardMembers.filter(row=>row.boardId===otherBoard),
    receipt:rows.boardDeletionReceipts.filter(row=>row.boardId===otherBoard),
  });
  const unrelatedBefore=unrelated(), transactions=[], waits=[];
  const db={async serializableTransaction(run){
    const staged=structuredClone(rows), operations=[], queries=[];
    const tx={
      async all({table,filter}){
        queries.push([table,filter]);
        return (staged[table]??[]).filter(row=>Object.entries(filter).every(([k,v])=>row[k]===v));
      },
      async one(q){return (await this.all(q))[0]??null;},
      update({table},id,change){operations.push(["update",table,id]); Object.assign(staged[table].find(row=>row.id===id),change);},
      delete({table},id){operations.push(["delete",table,id]); staged[table]=(staged[table]??[]).filter(row=>row.id!==id);},
      insert({table},row,{id}){operations.push(["insert",table,id]); (staged[table]??=[]).push({...row,id});},
    };
    const number=transactions.push({tx,operations,queries});
    const value=await run(tx);
    Object.assign(rows,staged); // Publish only the successful staged callback.
    return {value,wait:async()=>{waits.push(number);}};
  }};
  const store=createJazzPageLifetimeRetirementStore({enabled:true}), listTx=[], retired=[];
  const port={
    async listActive(tx,s){listTx.push(tx); assert.deepEqual(s,{kind:"board",boardId}); return store.listActive(tx,s);},
    setInactive(tx,id){retired.push([tx,id]); store.setInactive(tx,id);},
  };
  const input={boardId,actorId:accountId,requestId:"delete-a7r"};
  assert.deepEqual(await deletePrivateBoard(db,input,0,port),{boardId,deleted:true,replayed:false});
  assert.deepEqual(listTx,[transactions[0].tx]);
  assert.deepEqual(retired,ownActive.map(row=>[transactions[0].tx,row.id]));
  assert.deepEqual(waits,[1]);
  assert.deepEqual(unrelated(),unrelatedBefore);
  assert.deepEqual(rows.pageConfigLifetimes.filter(row=>row.boardId===boardId),
    [...ownActive.map(row=>({...row,active:false})),ownInactive]);
  assert.equal(rows.boards.some(row=>row.id===boardId),false);
  assert.deepEqual(rows.boardDeletionReceipts.filter(row=>row.boardId===boardId).map(row=>[row.id,row.requestId]),
    [[boardId,input.requestId]]);
  const afterFirst=structuredClone(rows);

  assert.deepEqual(await deletePrivateBoard(db,input,0,port),{boardId,deleted:true,replayed:true});
  assert.equal(transactions.length,2);
  assert.deepEqual(transactions[1].queries,[["boardDeletionReceipts",{id:boardId}]]);
  assert.deepEqual(transactions[1].operations,[]);
  assert.deepEqual(listTx,[transactions[0].tx]);
  assert.deepEqual(retired,ownActive.map(row=>[transactions[0].tx,row.id]));
  assert.deepEqual(waits,[1]);
  assert.deepEqual(rows,afterFirst);
  assert.deepEqual(unrelated(),unrelatedBefore);
});

test("partial injection remains independent: neither factory supplies its missing peer",async()=>{
  const birth=async()=>receipt;
  const entry=createBoardPageFirstCreateEntry({enabled:true,publicOrigin:origin,birth});
  assert.equal(typeof entry,"function");
  assert.equal(createJazzPageLifetimeRetirementStore(),undefined);
  const retirement=createJazzPageLifetimeRetirementStore({enabled:true});
  assert.ok(retirement);
  assert.equal(createBoardPageFirstCreateEntry(),undefined);
});

test("individually injected ports pass scope, lease and caller transaction without mounting a host",async()=>{
  const calls=[]; const beforeWriteSubmit=()=>calls.push("lease");
  const entry=createBoardPageFirstCreateEntry({enabled:true,publicOrigin:origin,async birth(s,input,controls){
    calls.push("birth"); assert.deepEqual(s,scope); assert.deepEqual(input,{markdown:"{}",requestId:"req"});
    assert.equal(controls.beforeWriteSubmit,beforeWriteSubmit); return receipt;
  }});
  const response=await entry(req(),{accountId,beforeWriteSubmit});
  assert.equal(response.status,201); assert.deepEqual(await response.json(),receipt); assert.deepEqual(calls,["lease","birth"]);
  const store=createJazzPageLifetimeRetirementStore({enabled:true}), h=boardFixture();
  let observed; const wrapped={async listActive(tx,s){observed=tx;return store.listActive(tx,s);},setInactive:store.setInactive};
  assert.equal((await remove(h,wrapped)).deleted,true); assert.equal(observed,h.tx());
  assert.equal(h.rows.pageConfigLifetimes[0].active,false); assert.equal(h.rows.boards.length,0);
});

test("retirement failure discards staged Board deletion changes in fake transaction", async()=>{
  const otherBoard="7ec047b2-416f-4f16-99ec-4ecf7f3fef77";
  const rows={
    boards:[{id:boardId,ownerId:accountId},{id:otherBoard,ownerId:accountId}],
    boardMembers:[{id:"member-a",boardId},{id:"member-b",boardId:otherBoard}],
    pageConfigLifetimes:[
      {id:"life-a",boardId,configEntityId:"page-a",lifetimeId:"one",active:true},
      {id:"life-b",boardId,configEntityId:"page-b",lifetimeId:"two",active:true},
      {id:"life-other",boardId:otherBoard,configEntityId:"page-other",lifetimeId:"three",active:true},
    ],
    boardDeletionReceipts:[{id:otherBoard,boardId:otherBoard,actorId:accountId,requestId:"other"}],
  };
  const original=structuredClone(rows), operations=[];
  let transaction, stagedAtFailure, commits=0;
  const db={async serializableTransaction(run){
    const staged=structuredClone(rows);
    const tx={
      async all({table,filter}){return (staged[table]??[]).filter(row=>Object.entries(filter).every(([k,v])=>row[k]===v));},
      async one(q){return (await this.all(q))[0]??null;},
      update({table},id,change){operations.push(["update",table,id]); Object.assign(staged[table].find(row=>row.id===id),change);},
      delete({table},id){operations.push(["delete",table,id]); staged[table]=(staged[table]??[]).filter(row=>row.id!==id);},
      insert({table},row,{id}){operations.push(["insert",table,id]); (staged[table]??=[]).push({...row,id});},
    };
    transaction=tx;
    const value=await run(tx); // Only a successful callback publishes staged state.
    Object.assign(rows,staged); commits++;
    return {value,wait:async()=>{}};
  }};
  const store=createJazzPageLifetimeRetirementStore({enabled:true});
  const failure=new Error("synthetic retirement failure");
  let retireCalls=0;
  const port={
    async listActive(tx,s){assert.equal(tx,transaction); assert.deepEqual(s,{kind:"board",boardId}); return store.listActive(tx,s);},
    setInactive(tx,id){
      assert.equal(tx,transaction);
      store.setInactive(tx,id);
      if(++retireCalls===1){stagedAtFailure=structuredClone(operations); throw failure;}
    },
  };
  await assert.rejects(deletePrivateBoard(db,{boardId,actorId:accountId,requestId:"delete"},0,port),error=>error===failure);
  assert.equal(retireCalls,1);
  assert.ok(stagedAtFailure.some(([op,table,id])=>op==="delete" && table==="boardMembers" && id==="member-a"));
  assert.ok(stagedAtFailure.some(([op,table,id])=>op==="update" && table==="pageConfigLifetimes" && id==="life-a"));
  assert.equal(operations.some(([op,table])=>(op==="delete" && table==="boards") || (op==="insert" && table==="boardDeletionReceipts")),false);
  assert.equal(commits,0);
  assert.deepEqual(rows,original);
});

test("A7S rejects an invalid retirement candidate set before any staged write", async (t)=>{
  const otherBoard="7ec047b2-416f-4f16-99ec-4ecf7f3fef77";
  const valid={id:"life-a",boardId,configEntityId:"page-a",lifetimeId:"one",active:true};
  const other={id:"life-other",boardId:otherBoard,configEntityId:"page-other",lifetimeId:"two",active:true};
  const cases=[
    ["mismatching board",other],
    ["duplicate config ID",{...valid,id:"life-dup",lifetimeId:"three"}],
    ["duplicate row ID",{...valid,configEntityId:"page-dup",lifetimeId:"four"}],
  ];
  for(const [name,invalid] of cases) await t.test(name,async()=>{
    const rows={
      boards:[{id:boardId,ownerId:accountId},{id:otherBoard,ownerId:accountId}],
      boardMembers:[{id:"member-a",boardId},{id:"member-other",boardId:otherBoard}],
      pageConfigLifetimes:[{...valid},{...other}],
      boardDeletionReceipts:[{id:otherBoard,boardId:otherBoard,actorId:accountId,requestId:"other"}],
    };
    const original=structuredClone(rows), staged=structuredClone(rows), operations=[];
    let listingCalls=0, setterCalls=0, commits=0;
    const tx={
      update({table},id,change){operations.push(["update",table,id]); Object.assign(staged[table].find(row=>row.id===id),change);},
      delete({table},id){operations.push(["delete",table,id]); staged[table]=(staged[table]??[]).filter(row=>row.id!==id);},
      insert({table},row,{id}){operations.push(["insert",table,id]); (staged[table]??=[]).push({...row,id});},
    };
    const fixture={async serializableTransaction(run){
      await run(tx);
      Object.assign(rows,staged);
      commits++;
    }};
    const store=createJazzPageLifetimeRetirementStore({enabled:true});
    const boardScope={kind:"board",boardId};
    await assert.rejects(fixture.serializableTransaction(callerTx=>retirePageLifetimes(callerTx,{
      async listActive(receivedTx,receivedScope){
        listingCalls++;
        assert.equal(receivedTx,tx);
        assert.deepEqual(receivedScope,boardScope);
        return [{...staged.pageConfigLifetimes[0]},{...invalid}];
      },
      setInactive(receivedTx,id){setterCalls++; store.setInactive(receivedTx,id);},
    },boardScope)),{message:"Invalid active Page lifetime set"});
    assert.equal(listingCalls,1);
    assert.equal(setterCalls,0);
    assert.deepEqual(operations,[]);
    assert.equal(commits,0);
    assert.deepEqual(staged,original);
    assert.deepEqual(rows,original);
  });
});
