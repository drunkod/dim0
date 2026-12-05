import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { adoptCapturedBoard, BoardAdoptionConflict, prepareBoardAdoptionSnapshot } from "../src/board-adoption.ts";
import { searchCanvasDocuments } from "../src/canvas-document.ts";
import { reconcileBoardAdoptionTail } from "../src/board-adoption-reconcile.ts";
import { readCanvasAsset } from "../src/canvas-assets.ts";
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied, listCanvasEntities, updateCanvasEntity } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
const uid = () => randomUUID();
const note = (boardId, id, patch = {}) => ({
  id, type: "note", version: 44, graphUid: boardId,
  label: { markdown: id }, content: { markdown: "body" },
  properties: { nodePosition: { type: "position", position: { x: 2, y: 3 } } },
  style: { type: "rectangle" }, ...patch,
});

for(const stale of ["none","source-sibling","destination-sibling"])test("Wave87 sibling-safe parent-only promotion: "+stale,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave87-sibling-move-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),from=uid(),to=uid(),childId=uid(),siblingA=uid(),siblingB=uid();
  const source=note(boardId,from,{version:1,style:{type:"folder"}}),destination=note(boardId,to,{version:1,style:{type:"folder"}});
  const child=note(boardId,childId,{version:1,parentId:from,style:{type:"rectangle"},content:{markdown:"Keep exact content"}});
  const siblings=[note(boardId,siblingA,{version:1,parentId:from,label:{markdown:"Source sibling"},content:{markdown:"Keep source sibling"},style:{type:"sheet"}}),
    note(boardId,siblingB,{version:1,parentId:to,label:{markdown:"Destination sibling"},content:{markdown:"Keep destination sibling"},style:{type:"sheet"}})];
  const entities=[source,destination,child,...siblings].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Two folders",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>row.payload.id===childId?{...row,payload:{...row.payload,parentId:to}}:row);
  const input={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"move_tail",entities:desired};
  const snapshot=async()=>{const db=server.db;return (await Promise.all([
    db.all(app.canvasEntities.where({boardId})),db.all(app.canvasBatchReceipts.where({boardId})),db.all(app.boardAdoptionReceipts.where({boardId})),
    db.all(app.canvasNoteRevisionHeads.where({boardId})),db.all(app.canvasNoteRevisions.where({boardId}))
  ])).map(rows=>rows.sort((a,b)=>a.id.localeCompare(b.id)))};
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await listCanvasEntities(server.db,boardId,actorId);
    assert.equal(original.length,5);
    const mutate=(id,patch)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
    for(const bad of [
      mutate(childId,{parentId:null}),mutate(childId,{parentId:uid()}),mutate(childId,{content:{markdown:"Changed body",other:"unrelated metadata"}}),mutate(siblingA,{parentId:uid()}),mutate(siblingB,{label:{markdown:"Changed sibling"}}),mutate(childId,{label:{markdown:"Changed title",color:"#123456"}}),
      mutate(from,{label:{markdown:"Changed folder"}}),mutate(childId,{properties:{}}),desired.slice(0,2),
      [...desired.slice(0,2),desired[0]],mutate(childId,{style:{type:"rectangle",groupIds:["group"]}})
    ]){const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:bad}),CanvasInvalid);assert.deepEqual(await snapshot(),before)}
    if(stale!=="none"){
      const id=stale==="source-sibling"?siblingA:siblingB,row=original.find(row=>row.id===id);
      await updateCanvasEntity(server.db,{boardId,actorId,id,expectedVersion:row.version,payload:{...row.payload,label:{markdown:"Independent change"}}});
      const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);console.log("WAVE87_STALE_SIBLING_PASS",JSON.stringify({stale,partialWrites:0,tailReceipts:before[1].length}));return;
    }
    const result=await reconcileBoardAdoptionTail(server.db,input);assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,actorId),moved=rows.find(row=>row.id===childId);
    assert.equal(rows.length,5);assert.equal(moved.version,2);assert.equal(moved.updatedBy,actorId);
    assert.deepEqual(moved.payload,{...child,parentId:to,version:2});
    for(const id of [from,to,siblingA,siblingB])assert.deepEqual(rows.find(row=>row.id===id),original.find(row=>row.id===id));
    const after=await snapshot();await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await listCanvasEntities(server.db,boardId,actorId),rows);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,requestId:"stale_again"}),CanvasConflict);
    assert.deepEqual(await snapshot(),after);
    const back={...input,previousCapturedSeq:5,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"move_back",entities};
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const final=await listCanvasEntities(server.db,boardId,actorId);
    assert.deepEqual(final.find(row=>row.id===childId).payload,{...child,version:3});
    for(const id of [from,to,siblingA,siblingB])assert.deepEqual(final.find(row=>row.id===id),original.find(row=>row.id===id));
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    console.log("WAVE87_SIBLING_MOVE_PASS",JSON.stringify({version:2,backVersion:3,siblingVersions:[1,1],folderVersions:[1,1],exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const stale of ["none","untouched-folder","destination-folder","untouched-sibling"])test("Wave89 three-root parent-only promotion: "+stale,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave89-multi-root-move-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),from=uid(),to=uid(),childId=uid(),siblingA=uid(),siblingB=uid(),other=uid(),siblingC=uid();
  const source=note(boardId,from,{version:1,style:{type:"folder"}}),destination=note(boardId,to,{version:1,style:{type:"folder"}}),untouched=note(boardId,other,{version:1,style:{type:"folder"}});
  const child=note(boardId,childId,{version:1,parentId:from,style:{type:"rectangle"},content:{markdown:"Keep exact content"}});
  const siblings=[note(boardId,siblingA,{version:1,parentId:from,label:{markdown:"Source sibling"},content:{markdown:"Keep source sibling"},style:{type:"sheet"}}),
    note(boardId,siblingB,{version:1,parentId:to,label:{markdown:"Destination sibling"},content:{markdown:"Keep destination sibling"},style:{type:"sheet"}})];
  const entities=[source,destination,untouched,child,...siblings,note(boardId,siblingC,{version:1,parentId:other,style:{type:"sheet"},content:{markdown:"Untouched folder sibling"}})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Three folders",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>row.payload.id===childId?{...row,payload:{...row.payload,parentId:to}}:row);
  const input={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"move_tail",entities:desired};
  const snapshot=async()=>{const db=server.db;return (await Promise.all([
    db.all(app.canvasEntities.where({boardId})),db.all(app.canvasBatchReceipts.where({boardId})),db.all(app.boardAdoptionReceipts.where({boardId})),
    db.all(app.canvasNoteRevisionHeads.where({boardId})),db.all(app.canvasNoteRevisions.where({boardId}))
  ])).map(rows=>rows.sort((a,b)=>a.id.localeCompare(b.id)))};
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await listCanvasEntities(server.db,boardId,actorId);
    assert.equal(original.length,7);
    const mutate=(id,patch)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
    for(const bad of [
      mutate(childId,{parentId:null}),mutate(childId,{parentId:uid()}),mutate(childId,{content:{markdown:"Changed body",other:"unrelated metadata"}}),mutate(siblingA,{parentId:uid()}),mutate(siblingB,{label:{markdown:"Changed sibling"}}),mutate(childId,{label:{markdown:"Changed title",color:"#123456"}}),
      mutate(from,{label:{markdown:"Changed folder"}}),mutate(childId,{properties:{}}),desired.slice(0,2),
      [...desired.slice(0,2),desired[0]],mutate(childId,{style:{type:"rectangle",groupIds:["group"]}})
    ]){const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:bad}),CanvasInvalid);assert.deepEqual(await snapshot(),before)}
    if(stale!=="none"){
      const id=stale==="untouched-folder"?other:stale==="destination-folder"?to:siblingC,row=original.find(row=>row.id===id);
      await updateCanvasEntity(server.db,{boardId,actorId,id,expectedVersion:row.version,payload:{...row.payload,label:{markdown:"Independent change"}}});
      const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);console.log("WAVE89_STALE_OTHER_RECORD_PASS",JSON.stringify({stale,partialWrites:0,tailReceipts:before[1].length}));return;
    }
    const result=await reconcileBoardAdoptionTail(server.db,input);assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,actorId),moved=rows.find(row=>row.id===childId);
    assert.equal(rows.length,7);assert.equal(moved.version,2);assert.equal(moved.updatedBy,actorId);
    assert.deepEqual(moved.payload,{...child,parentId:to,version:2});
    for(const id of [from,to,other,siblingA,siblingB,siblingC])assert.deepEqual(rows.find(row=>row.id===id),original.find(row=>row.id===id));
    const after=await snapshot();await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await listCanvasEntities(server.db,boardId,actorId),rows);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,requestId:"stale_again"}),CanvasConflict);
    assert.deepEqual(await snapshot(),after);
    const onward={...input,previousCapturedSeq:5,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"move_onward",entities:entities.map(row=>row.payload.id===childId?{...row,payload:{...row.payload,parentId:other}}:row)};
    const onwardReceipt=await reconcileBoardAdoptionTail(server.db,onward);
    const onwardRows=await listCanvasEntities(server.db,boardId,actorId);
    assert.deepEqual(onwardRows.find(row=>row.id===childId).payload,{...child,parentId:other,version:3});
    for(const id of [from,to,other,siblingA,siblingB,siblingC])assert.deepEqual(onwardRows.find(row=>row.id===id),original.find(row=>row.id===id));
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,onward),{...onwardReceipt,replayed:true});
    const back={...input,previousCapturedSeq:6,previous:onwardRows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:7,requestId:"move_back",entities};
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const final=await listCanvasEntities(server.db,boardId,actorId);
    assert.deepEqual(final.find(row=>row.id===childId).payload,{...child,version:4});
    for(const id of [from,to,other,siblingA,siblingB,siblingC])assert.deepEqual(final.find(row=>row.id===id),original.find(row=>row.id===id));
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    console.log("WAVE89_MULTI_ROOT_MOVE_PASS",JSON.stringify({version:2,onwardVersion:3,backVersion:4,siblingVersions:[1,1,1],folderVersions:[1,1,1],exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const staleSecond of [false,true])test("Wave92 two-child parent-only transaction: stale second="+staleSecond,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave92-two-move-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),a=uid(),b=uid(),c=uid(),first=uid(),second=uid(),untouched=uid();
  const entities=[note(boardId,a,{version:1,style:{type:"folder"}}),note(boardId,b,{version:1,style:{type:"folder"}}),
    note(boardId,c,{version:1,style:{type:"folder"}}),note(boardId,first,{version:1,parentId:a}),
    note(boardId,second,{version:1,parentId:b,style:{type:"sheet"}}),note(boardId,untouched,{version:1,parentId:c})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Two simultaneous moves",requestId:"initial",capturedSeq:1,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>row.payload.id===first?{...row,payload:{...row.payload,parentId:c}}:
    row.payload.id===second?{...row,payload:{...row.payload,parentId:a}}:row);
  const input={initial,previousCapturedSeq:1,previous,capturedSeq:2,requestId:"two_moves",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,
    app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await server.db.all(table.where({boardId}))).sort((x,y)=>x.id.localeCompare(y.id))));
  const get=async()=>listCanvasEntities(server.db,boardId,actorId);
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await get();
    if(staleSecond){
      const row=original.find(row=>row.id===second);
      await updateCanvasEntity(server.db,{boardId,actorId,id:second,expectedVersion:row.version,payload:{...row.payload,label:{markdown:"Independent second child edit"}}});
      const before=await snapshot(),beforeRows=await get();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);assert.deepEqual(await get(),beforeRows);
      assert.deepEqual(beforeRows.find(row=>row.id===first),original.find(row=>row.id===first));
      console.log("WAVE92_STALE_SECOND_MOVE_PASS",JSON.stringify({partialWrites:0,successReceipts:before[1].length}));
      return;
    }
    const before=await snapshot();
    const bad=desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,label:{markdown:"Unrelated title"}}}:row);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:bad}),CanvasInvalid);
    assert.deepEqual(await snapshot(),before);
    const result=await reconcileBoardAdoptionTail(server.db,input),rows=await get();
    assert.equal(result.replayed,false);assert.equal(rows.length,original.length);
    for(const [id,parentId] of [[first,c],[second,a]]){
      const old=original.find(row=>row.id===id),row=rows.find(row=>row.id===id);
      assert.deepEqual(row,{...old,version:2,updatedBy:actorId,payload:{...old.payload,version:2,parentId}});
    }
    for(const id of [a,b,c,untouched])assert.deepEqual(rows.find(row=>row.id===id),original.find(row=>row.id===id));
    const after=await snapshot();assert.equal(after[1].length,before[1].length+1);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await get(),rows);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,requestId:"stale_new_request"}),CanvasConflict);
    assert.deepEqual(await snapshot(),after);
    console.log("WAVE92_TWO_MOVE_PASS",JSON.stringify({movedVersions:[2,2],untouchedVersions:[1,1,1,1],exactReplay:true,receiptId:result.receiptId}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const staleLast of [false,true])test("Wave97 three-child parent-only transaction: stale last="+staleLast,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave97-three-move-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),a=uid(),b=uid(),c=uid(),first=uid(),second=uid(),third=uid(),untouched=uid();
  const entities=[note(boardId,a,{version:1,style:{type:"folder"}}),note(boardId,b,{version:1,style:{type:"folder"}}),
    note(boardId,c,{version:1,style:{type:"folder"}}),note(boardId,first,{version:1,parentId:a}),
    note(boardId,second,{version:1,parentId:b,style:{type:"sheet"}}),note(boardId,untouched,{version:1,parentId:a}),
    note(boardId,third,{version:1,parentId:c})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Three simultaneous moves",requestId:"initial",capturedSeq:1,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const parents=new Map([[first,c],[second,a],[third,b]]);
  const desired=entities.map(row=>parents.has(row.payload.id)?{...row,payload:{...row.payload,parentId:parents.get(row.payload.id)}}:row);
  assert.equal(desired.at(-1).payload.id,third);
  const input={initial,previousCapturedSeq:1,previous,capturedSeq:4,requestId:"three_moves",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,
    app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await server.db.all(table.where({boardId}))).sort((x,y)=>x.id.localeCompare(y.id))));
  const get=async()=>listCanvasEntities(server.db,boardId,actorId);
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await get();
    if(staleLast){
      const row=original.find(row=>row.id===third);
      await updateCanvasEntity(server.db,{boardId,actorId,id:third,expectedVersion:row.version,payload:{...row.payload,label:{markdown:"Independent last child edit"}}});
      const before=await snapshot(),beforeRows=await get();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);assert.deepEqual(await get(),beforeRows);
      for(const id of [first,second])assert.deepEqual(beforeRows.find(row=>row.id===id),original.find(row=>row.id===id));
      assert.equal(before[1].length,0);
      console.log("WAVE97_STALE_LAST_MOVE_PASS",JSON.stringify({partialWrites:0,successReceipts:before[1].length}));return;
    }
    const before=await snapshot();
    const result=await reconcileBoardAdoptionTail(server.db,input),rows=await get();
    assert.equal(result.replayed,false);assert.equal(rows.length,7);
    for(const old of original){const row=rows.find(row=>row.id===old.id);
      assert.deepEqual(row,parents.has(old.id)?{...old,version:2,updatedBy:actorId,payload:{...old.payload,version:2,parentId:parents.get(old.id)}}:old);
    }
    const after=await snapshot();assert.equal(after[1].length,before[1].length+1);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await get(),rows);
    const back={...input,previousCapturedSeq:4,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:5,requestId:"return_all",entities};
    const newParticipant=desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,parentId:b}}:row);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,entities:newParticipant,requestId:"add_participant"}),CanvasInvalid);
    assert.deepEqual(await snapshot(),after);
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const returned=await get(),afterBack=await snapshot();
    for(const old of original)assert.deepEqual(returned.find(row=>row.id===old.id),parents.has(old.id)?{...old,version:3,updatedBy:actorId,payload:{...old.payload,version:3}}:old);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,previousCapturedSeq:5,previous:returned.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"new_after_return",entities:entities.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,parentId:b}}:row)}),CanvasInvalid);
    assert.deepEqual(await snapshot(),afterBack);
    console.log("WAVE97_THREE_MOVE_PASS",JSON.stringify({movedVersions:[2,2,2],untouchedVersions:[1,1,1,1],exactReplay:true,returnedVersions:[3,3,3],newParticipantDenied:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const staleLast of [false,true])test("Wave98 three-child initial move/body transaction: stale last="+staleLast,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave98-move-body-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),a=uid(),b=uid(),c=uid(),first=uid(),second=uid(),third=uid(),untouched=uid();
  const entities=[note(boardId,a,{version:1,style:{type:"folder"}}),note(boardId,b,{version:1,style:{type:"folder"}}),
    note(boardId,c,{version:1,style:{type:"folder"}}),note(boardId,first,{version:1,parentId:a}),
    note(boardId,second,{version:1,parentId:b,style:{type:"sheet"}}),note(boardId,untouched,{version:1,parentId:a}),
    note(boardId,third,{version:1,parentId:c})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Three simultaneous moves",requestId:"initial",capturedSeq:1,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const parents=new Map([[first,c],[second,a],[third,b]]);
  const editedBody="Wave98 saved moved body";
  const desired=entities.map(row=>parents.has(row.payload.id)?{...row,payload:{...row.payload,parentId:parents.get(row.payload.id),...(row.payload.id===first?{content:{markdown:editedBody}}:{})}}:row);
  const returnedDesired=entities.map(row=>row.payload.id===first?{...row,payload:{...row.payload,content:{markdown:editedBody}}}:row);
  assert.equal(desired.at(-1).payload.id,third);
  const input={initial,previousCapturedSeq:1,previous,capturedSeq:4,requestId:"three_moves",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,
    app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await server.db.all(table.where({boardId}))).sort((x,y)=>x.id.localeCompare(y.id))));
  const get=async()=>listCanvasEntities(server.db,boardId,actorId);
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await get();
    if(staleLast){
      const row=original.find(row=>row.id===third);
      await updateCanvasEntity(server.db,{boardId,actorId,id:third,expectedVersion:row.version,payload:{...row.payload,label:{markdown:"Independent last child edit"}}});
      const before=await snapshot(),beforeRows=await get();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);assert.deepEqual(await get(),beforeRows);
      for(const id of [first,second])assert.deepEqual(beforeRows.find(row=>row.id===id),original.find(row=>row.id===id));
      assert.equal(before[1].length,0);
      console.log("WAVE98_STALE_LAST_BODY_MOVE_PASS",JSON.stringify({partialWrites:0,successReceipts:before[1].length}));return;
    }
    const before=await snapshot();
    for(const invalid of [
      desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,content:{markdown:"Unrelated body"}}}:row),
      desired.map(row=>row.payload.id===second?{...row,payload:{...row.payload,content:{markdown:"Second body",metadata:"not permitted"}}}:row)
    ]){await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:invalid}),CanvasInvalid);assert.deepEqual(await snapshot(),before);}
    const result=await reconcileBoardAdoptionTail(server.db,input),rows=await get();
    assert.equal(result.replayed,false);assert.equal(rows.length,7);
    for(const old of original){const row=rows.find(row=>row.id===old.id);
      assert.deepEqual(row,parents.has(old.id)?{...old,version:2,updatedBy:actorId,payload:{...old.payload,version:2,parentId:parents.get(old.id),...(old.id===first?{content:{markdown:editedBody}}:{})}}:old);
    }
    const after=await snapshot();assert.equal(after[1].length,before[1].length+1);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await get(),rows);
    const back={...input,previousCapturedSeq:4,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:5,requestId:"return_all",entities:returnedDesired};
    const newParticipant=desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,parentId:b}}:row);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,entities:newParticipant,requestId:"add_participant"}),CanvasInvalid);
    assert.deepEqual(await snapshot(),after);
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const returned=await get(),afterBack=await snapshot();
    for(const old of original)assert.deepEqual(returned.find(row=>row.id===old.id),parents.has(old.id)?{...old,version:3,updatedBy:actorId,payload:{...old.payload,version:3,...(old.id===first?{content:{markdown:editedBody}}:{})}}:old);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,previousCapturedSeq:5,previous:returned.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"new_after_return",entities:returnedDesired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,parentId:b}}:row)}),CanvasInvalid);
    assert.deepEqual(await snapshot(),afterBack);
    console.log("WAVE98_MOVE_BODY_PASS",JSON.stringify({movedVersions:[2,2,2],untouchedVersions:[1,1,1,1],exactReplay:true,returnedVersions:[3,3,3],newParticipantDenied:true,movedBodyPreserved:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const staleLast of [false,true])test("Wave102 three-child initial two-body transaction: stale last="+staleLast,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave102-move-body-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),a=uid(),b=uid(),c=uid(),first=uid(),second=uid(),third=uid(),untouched=uid();
  const entities=[note(boardId,a,{version:1,style:{type:"folder"}}),note(boardId,b,{version:1,style:{type:"folder"}}),
    note(boardId,c,{version:1,style:{type:"folder"}}),note(boardId,first,{version:1,parentId:a}),
    note(boardId,second,{version:1,parentId:b,style:{type:"sheet"}}),note(boardId,untouched,{version:1,parentId:a}),
    note(boardId,third,{version:1,parentId:c})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Three simultaneous moves",requestId:"initial",capturedSeq:1,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const parents=new Map([[first,c],[second,a],[third,b]]);
  const editedBodies=new Map([[first,"Wave102 first edited body"],[third,"Wave102 last edited body"]]);
  const desired=entities.map(row=>parents.has(row.payload.id)?{...row,payload:{...row.payload,parentId:parents.get(row.payload.id),...(editedBodies.has(row.payload.id)?{content:{markdown:editedBodies.get(row.payload.id)}}:{})}}:row);
  const returnedDesired=entities.map(row=>editedBodies.has(row.payload.id)?{...row,payload:{...row.payload,content:{markdown:editedBodies.get(row.payload.id)}}}:row);
  assert.equal(desired.at(-1).payload.id,third);
  const input={initial,previousCapturedSeq:1,previous,capturedSeq:4,requestId:"three_moves",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,
    app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await server.db.all(table.where({boardId}))).sort((x,y)=>x.id.localeCompare(y.id))));
  const get=async()=>listCanvasEntities(server.db,boardId,actorId);
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await get();
    if(staleLast){
      const row=original.find(row=>row.id===third);
      await updateCanvasEntity(server.db,{boardId,actorId,id:third,expectedVersion:row.version,payload:{...row.payload,label:{markdown:"Independent last child edit"}}});
      const before=await snapshot(),beforeRows=await get();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);assert.deepEqual(await get(),beforeRows);
      for(const id of [first,second])assert.deepEqual(beforeRows.find(row=>row.id===id),original.find(row=>row.id===id));
      assert.equal(before[1].length,0);
      console.log("WAVE102_STALE_LAST_BODY_MOVE_PASS",JSON.stringify({partialWrites:0,successReceipts:before[1].length}));return;
    }
    const before=await snapshot();
    for(const invalid of [
      desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,content:{markdown:"Unrelated body"}}}:row),
      desired.map(row=>row.payload.id===second?{...row,payload:{...row.payload,content:{markdown:"Second body",metadata:"not permitted"}}}:row)
    ]){await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:invalid}),CanvasInvalid);assert.deepEqual(await snapshot(),before);}
    const result=await reconcileBoardAdoptionTail(server.db,input),rows=await get();
    assert.equal(result.replayed,false);assert.equal(rows.length,7);
    for(const old of original){const row=rows.find(row=>row.id===old.id);
      assert.deepEqual(row,parents.has(old.id)?{...old,version:2,updatedBy:actorId,payload:{...old.payload,version:2,parentId:parents.get(old.id),...(editedBodies.has(old.id)?{content:{markdown:editedBodies.get(old.id)}}:{})}}:old);
    }
    const after=await snapshot();assert.equal(after[1].length,before[1].length+1);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await get(),rows);
    const back={...input,previousCapturedSeq:4,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:5,requestId:"return_all",entities:returnedDesired};
    const newParticipant=desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,parentId:b}}:row);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,entities:newParticipant,requestId:"add_participant"}),CanvasInvalid);
    assert.deepEqual(await snapshot(),after);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,requestId:"edit_after_ack",entities:returnedDesired.map(row=>row.payload.id===third?{...row,payload:{...row.payload,content:{markdown:"forbidden subsequent edit"}}}:row)}),CanvasInvalid);
    assert.deepEqual(await snapshot(),after);
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const returned=await get(),afterBack=await snapshot();
    for(const old of original)assert.deepEqual(returned.find(row=>row.id===old.id),parents.has(old.id)?{...old,version:3,updatedBy:actorId,payload:{...old.payload,version:3,...(editedBodies.has(old.id)?{content:{markdown:editedBodies.get(old.id)}}:{})}}:old);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,previousCapturedSeq:5,previous:returned.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"new_after_return",entities:returnedDesired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,parentId:b}}:row)}),CanvasInvalid);
    assert.deepEqual(await snapshot(),afterBack);
    console.log("WAVE102_TWO_MOVED_BODIES_PASS",JSON.stringify({movedVersions:[2,2,2],untouchedVersions:[1,1,1,1],exactReplay:true,returnedVersions:[3,3,3],newParticipantDenied:true,movedBodyPreserved:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const staleLast of [false,true])test("Wave104 three-child initial caption/body transaction: stale last="+staleLast,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave104-move-body-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),a=uid(),b=uid(),c=uid(),first=uid(),second=uid(),third=uid(),untouched=uid();
  const entities=[note(boardId,a,{version:1,style:{type:"folder"}}),note(boardId,b,{version:1,style:{type:"folder"}}),
    note(boardId,c,{version:1,style:{type:"folder"}}),note(boardId,first,{version:1,parentId:a,label:{markdown:"Original first",color:"#abcdef"}}),
    note(boardId,second,{version:1,parentId:b,style:{type:"sheet"}}),note(boardId,untouched,{version:1,parentId:a}),
    note(boardId,third,{version:1,parentId:c,label:{markdown:"Original third",color:"#abcdef"}})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Three simultaneous moves",requestId:"initial",capturedSeq:1,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const parents=new Map([[first,c],[second,a],[third,b]]);
  const editedBodies=new Map([[first,"Wave104 first edited body"]]);
  const editedTitles=new Map([[first,"Wave104 first caption"],[third,"Wave104 last caption"]]);
  const text=(payload)=>({... (editedBodies.has(payload.id)?{content:{...payload.content,markdown:editedBodies.get(payload.id)}}:{}),
    ...(editedTitles.has(payload.id)?{label:{...payload.label,markdown:editedTitles.get(payload.id)}}:{})});
  const desired=entities.map(row=>parents.has(row.payload.id)?{...row,payload:{...row.payload,parentId:parents.get(row.payload.id),...text(row.payload)}}:row);
  const returnedDesired=entities.map(row=>editedTitles.has(row.payload.id)?{...row,payload:{...row.payload,...text(row.payload)}}:row);
  assert.equal(desired.at(-1).payload.id,third);
  const input={initial,previousCapturedSeq:1,previous,capturedSeq:4,requestId:"three_moves",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,
    app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await server.db.all(table.where({boardId}))).sort((x,y)=>x.id.localeCompare(y.id))));
  const get=async()=>listCanvasEntities(server.db,boardId,actorId);
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await get();
    if(staleLast){
      const row=original.find(row=>row.id===third);
      await updateCanvasEntity(server.db,{boardId,actorId,id:third,expectedVersion:row.version,payload:{...row.payload,label:{markdown:"Independent last child edit"}}});
      const before=await snapshot(),beforeRows=await get();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);assert.deepEqual(await get(),beforeRows);
      for(const id of [first,second])assert.deepEqual(beforeRows.find(row=>row.id===id),original.find(row=>row.id===id));
      assert.equal(before[1].length,0);
      console.log("WAVE104_STALE_LAST_CAPTION_MOVE_PASS",JSON.stringify({partialWrites:0,successReceipts:before[1].length}));return;
    }
    const before=await snapshot();
    for(const invalid of [
      desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,content:{markdown:"Unrelated body"}}}:row),
      desired.map(row=>row.payload.id===second?{...row,payload:{...row.payload,content:{markdown:"Second body",metadata:"not permitted"}}}:row),
      desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,label:{markdown:"Unrelated caption"}}}:row),
      desired.map(row=>row.payload.id===first?{...row,payload:{...row.payload,label:{markdown:"New caption",color:"#123456"}}}:row),
      desired.map(row=>row.payload.id===third?{...row,payload:{...row.payload,label:{markdown:"x".repeat(2001),color:"#abcdef"}}}:row)
    ]){await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:invalid}),CanvasInvalid);assert.deepEqual(await snapshot(),before);}
    const result=await reconcileBoardAdoptionTail(server.db,input),rows=await get();
    assert.equal(result.replayed,false);assert.equal(rows.length,7);
    for(const old of original){const row=rows.find(row=>row.id===old.id);
      assert.deepEqual(row,parents.has(old.id)?{...old,version:2,updatedBy:actorId,payload:{...old.payload,version:2,parentId:parents.get(old.id),...text(old.payload)}}:old);
    }
    const after=await snapshot();assert.equal(after[1].length,before[1].length+1);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await get(),rows);
    const back={...input,previousCapturedSeq:4,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:5,requestId:"return_all",entities:returnedDesired};
    const newParticipant=desired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,parentId:b}}:row);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,entities:newParticipant,requestId:"add_participant"}),CanvasInvalid);
    assert.deepEqual(await snapshot(),after);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,requestId:"edit_after_ack",entities:returnedDesired.map(row=>row.payload.id===third?{...row,payload:{...row.payload,label:{markdown:"forbidden subsequent edit",color:"#abcdef"}}}:row)}),CanvasInvalid);
    assert.deepEqual(await snapshot(),after);
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const returned=await get(),afterBack=await snapshot();
    for(const old of original)assert.deepEqual(returned.find(row=>row.id===old.id),parents.has(old.id)?{...old,version:3,updatedBy:actorId,payload:{...old.payload,version:3,...text(old.payload)}}:old);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,previousCapturedSeq:5,previous:returned.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"new_after_return",entities:returnedDesired.map(row=>row.payload.id===untouched?{...row,payload:{...row.payload,parentId:b}}:row)}),CanvasInvalid);
    assert.deepEqual(await snapshot(),afterBack);
    console.log("WAVE104_MOVED_CAPTIONS_PASS",JSON.stringify({movedVersions:[2,2,2],untouchedVersions:[1,1,1,1],exactReplay:true,returnedVersions:[3,3,3],newParticipantDenied:true,movedBodyPreserved:true,captionAndMetadataPreserved:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const stale of [false,true])test("Wave106 nested sibling parent-only adoption transaction: stale destination="+stale,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave106-nested-move-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),root=uid(),from=uid(),to=uid(),child=uid(),sibling=uid(),otherRoot=uid(),other=uid();
  const entities=[note(boardId,root,{version:1,style:{type:"folder"}}),
    note(boardId,from,{version:1,parentId:root,style:{type:"folder"}}),
    note(boardId,to,{version:1,parentId:root,style:{type:"folder"}}),
    note(boardId,child,{version:1,parentId:from,label:{markdown:"Move me",color:"#abcdef"},content:{markdown:"Preserved body"},style:{type:"sheet"}}),
    note(boardId,sibling,{version:1,parentId:to,style:{type:"sheet"}}),
    note(boardId,otherRoot,{version:1,style:{type:"folder"}}),
    note(boardId,other,{version:1,parentId:otherRoot,style:{type:"folder"}})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Nested sibling move",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const mutate=(rows,id,patch)=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
  const desired=mutate(entities,child,{parentId:to});
  const input={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"nested_move",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,
    app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasPatchReceipts].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await listCanvasEntities(server.db,boardId,actorId);
    assert.equal(original.length,7);
    for(const bad of [
      mutate(desired,child,{parentId:root}),mutate(desired,child,{parentId:other}),mutate(desired,child,{parentId:uid()}),
      mutate(desired,child,{content:{markdown:"Mixed body change",language:"other"}}),mutate(desired,child,{label:{markdown:"Mixed title",color:"#123456"}}),
      mutate(desired,sibling,{parentId:from,content:{markdown:"Mixed body",language:"other"}}),mutate(desired,to,{label:{markdown:"Changed destination"}}),
      mutate(desired,to,{parentId:otherRoot}),desired.filter(r=>r.payload.id!==to)
    ]){
      const before=await snapshot();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:bad}),CanvasInvalid);
      assert.deepEqual(await snapshot(),before);
    }
    if(stale){
      const target=original.find(row=>row.id===to);
      await updateCanvasEntity(server.db,{boardId,actorId,id:to,expectedVersion:1,payload:{...target.payload,label:{markdown:"Independent folder caption"}}});
      const before=await snapshot();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);assert.equal(before[1].length,0);
      console.log("WAVE106_STALE_DESTINATION_PASS",JSON.stringify({partialWrites:0,tailReceipts:before[1].length}));
      return;
    }
    const result=await reconcileBoardAdoptionTail(server.db,input);
    assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,actorId);
    const expected=original.map(row=>row.id===child?{...row,version:2,updatedBy:actorId,payload:{...row.payload,version:2,parentId:to}}:row);
    assert.deepEqual(rows,expected);
    const committed=await snapshot();assert.equal(committed[1].length,1);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),committed);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,requestId:"stale_new_request"}),CanvasConflict);
    assert.deepEqual(await snapshot(),committed);
    const back={...input,previousCapturedSeq:5,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"nested_back",entities};
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const final=await listCanvasEntities(server.db,boardId,actorId);
    assert.deepEqual(final,original.map(row=>row.id===child?{...row,version:3,updatedBy:actorId,payload:{...row.payload,version:3}}:row));
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    const beforeNew=await snapshot();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,previousCapturedSeq:6,previous:final.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:7,requestId:"new_participant",entities:mutate(entities,sibling,{parentId:from})}),CanvasInvalid);
    assert.deepEqual(await snapshot(),beforeNew);
    console.log("WAVE106_NESTED_MOVE_TRANSACTION_PASS",JSON.stringify({version:2,backVersion:3,immutableRows:6,exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const stale of [false,true])test("Wave107 two nested sibling adoption transaction: stale second child="+stale,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave107-two-nested-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),root=uid(),from=uid(),to=uid(),child=uid(),sibling=uid(),untouched=uid(),otherRoot=uid(),other=uid();
  const entities=[note(boardId,root,{version:1,style:{type:"folder"}}),
    note(boardId,from,{version:1,parentId:root,style:{type:"folder"}}),
    note(boardId,to,{version:1,parentId:root,style:{type:"folder"}}),
    note(boardId,child,{version:1,parentId:from,label:{markdown:"Move me",color:"#abcdef"},content:{markdown:"Preserved body"},style:{type:"sheet"}}),
    note(boardId,sibling,{version:1,parentId:to,style:{type:"sheet"}}),
    note(boardId,untouched,{version:1,parentId:from,style:{type:"sheet"},content:{markdown:"Do not move"}}),
    note(boardId,otherRoot,{version:1,style:{type:"folder"}}),
    note(boardId,other,{version:1,parentId:otherRoot,style:{type:"folder"}})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Nested sibling move",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const mutate=(rows,id,patch)=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
  const desired=mutate(mutate(entities,child,{parentId:to}),sibling,{parentId:from});
  const input={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"nested_move",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,
    app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasPatchReceipts].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await listCanvasEntities(server.db,boardId,actorId);
    assert.equal(original.length,8);
    for(const bad of [
      mutate(desired,child,{parentId:root}),mutate(desired,child,{parentId:other}),mutate(desired,child,{parentId:uid()}),
      mutate(desired,child,{content:{markdown:"Mixed body change",language:"other"}}),mutate(desired,child,{label:{markdown:"Mixed title",color:"#123456"}}),
      mutate(desired,untouched,{parentId:to}),mutate(desired,sibling,{parentId:from,content:{markdown:"Mixed body",language:"other"}}),mutate(desired,to,{label:{markdown:"Changed destination"}}),
      mutate(desired,to,{parentId:otherRoot}),desired.filter(r=>r.payload.id!==to)
    ]){
      const before=await snapshot();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:bad}),CanvasInvalid);
      assert.deepEqual(await snapshot(),before);
    }
    if(stale){
      const target=original.find(row=>row.id===sibling);
      await updateCanvasEntity(server.db,{boardId,actorId,id:sibling,expectedVersion:1,payload:{...target.payload,label:{markdown:"Independent second child caption"}}});
      const before=await snapshot();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);assert.equal(before[1].length,0);
      console.log("WAVE107_STALE_SECOND_CHILD_PASS",JSON.stringify({partialWrites:0,tailReceipts:before[1].length}));
      return;
    }
    const result=await reconcileBoardAdoptionTail(server.db,input);
    assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,actorId);
    const expected=original.map(row=>[child,sibling].includes(row.id)?{...row,version:2,updatedBy:actorId,payload:{...row.payload,version:2,parentId:row.id===child?to:from}}:row);
    assert.deepEqual(rows,expected);
    const committed=await snapshot();assert.equal(committed[1].length,1);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),committed);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,requestId:"stale_new_request"}),CanvasConflict);
    assert.deepEqual(await snapshot(),committed);
    const back={...input,previousCapturedSeq:5,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"nested_back",entities};
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const final=await listCanvasEntities(server.db,boardId,actorId);
    assert.deepEqual(final,original.map(row=>[child,sibling].includes(row.id)?{...row,version:3,updatedBy:actorId,payload:{...row.payload,version:3}}:row));
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    const beforeNew=await snapshot();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,previousCapturedSeq:6,previous:final.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:7,requestId:"new_participant",entities:mutate(entities,untouched,{parentId:to})}),CanvasInvalid);
    assert.deepEqual(await snapshot(),beforeNew);
    console.log("WAVE107_TWO_NESTED_TRANSACTION_PASS",JSON.stringify({versions:[2,2],backVersions:[3,3],immutableRows:6,exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const stale of [false,true])test("Wave108 nested caption/body and two moves: stale second child="+stale,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave108-nested-text-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),root=uid(),from=uid(),to=uid(),child=uid(),sibling=uid(),untouched=uid(),otherRoot=uid(),other=uid();
  const entities=[note(boardId,root,{version:1,style:{type:"folder"}}),
    note(boardId,from,{version:1,parentId:root,style:{type:"folder"}}),
    note(boardId,to,{version:1,parentId:root,style:{type:"folder"}}),
    note(boardId,child,{version:1,parentId:from,label:{markdown:"Move me",color:"#abcdef"},content:{markdown:"Preserved body"},style:{type:"sheet"}}),
    note(boardId,sibling,{version:1,parentId:to,style:{type:"sheet"}}),
    note(boardId,untouched,{version:1,parentId:from,style:{type:"sheet"},content:{markdown:"Do not move"}}),
    note(boardId,otherRoot,{version:1,style:{type:"folder"}}),
    note(boardId,other,{version:1,parentId:otherRoot,style:{type:"folder"}})].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Nested sibling move",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const mutate=(rows,id,patch)=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
  const newLabel={markdown:"Revised caption",color:"#abcdef"},newContent={markdown:"Revised body"};
  const desired=mutate(mutate(entities,child,{parentId:to,label:newLabel,content:newContent}),sibling,{parentId:from});
  const input={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"nested_move",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,
    app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasPatchReceipts].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    await adoptCapturedBoard(server.db,initial);
    const original=await listCanvasEntities(server.db,boardId,actorId);
    assert.equal(original.length,8);
    for(const bad of [
      mutate(desired,child,{parentId:root}),mutate(desired,child,{parentId:other}),mutate(desired,child,{parentId:uid()}),
      mutate(desired,child,{content:{markdown:"Mixed body change",language:"other"}}),mutate(desired,child,{label:{markdown:"Mixed title",color:"#123456"}}),
      mutate(desired,untouched,{parentId:to}),mutate(desired,untouched,{content:{markdown:"Unrelated text"}}),mutate(desired,sibling,{parentId:from,content:{markdown:"Mixed body",language:"other"}}),mutate(desired,to,{label:{markdown:"Changed destination"}}),
      mutate(desired,to,{parentId:otherRoot}),desired.filter(r=>r.payload.id!==to)
    ]){
      const before=await snapshot();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:bad}),CanvasInvalid);
      assert.deepEqual(await snapshot(),before);
    }
    if(stale){
      const target=original.find(row=>row.id===sibling);
      await updateCanvasEntity(server.db,{boardId,actorId,id:sibling,expectedVersion:1,payload:{...target.payload,label:{markdown:"Independent second child caption"}}});
      const before=await snapshot();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);assert.equal(before[1].length,0);
      console.log("WAVE108_STALE_SECOND_CHILD_PASS",JSON.stringify({partialWrites:0,tailReceipts:before[1].length}));
      return;
    }
    const result=await reconcileBoardAdoptionTail(server.db,input);
    assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,actorId);
    const expected=original.map(row=>[child,sibling].includes(row.id)?{...row,version:2,updatedBy:actorId,payload:{...row.payload,version:2,parentId:row.id===child?to:from,...(row.id===child?{label:newLabel,content:newContent}:{})}}:row);
    assert.deepEqual(rows,expected);
    const committed=await snapshot();assert.equal(committed[1].length,1);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),committed);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,requestId:"stale_new_request"}),CanvasConflict);
    assert.deepEqual(await snapshot(),committed);
    const back={...input,previousCapturedSeq:5,previous:rows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:6,requestId:"nested_back",entities:mutate(entities,child,{label:newLabel,content:newContent})};
    for(const invalid of [mutate(back.entities,child,{label:{...newLabel,markdown:"Later caption"}}),mutate(back.entities,child,{content:{markdown:"Later body"}})]){
      const before=await snapshot();
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,entities:invalid}),CanvasInvalid);
      assert.deepEqual(await snapshot(),before);
    }
    const backReceipt=await reconcileBoardAdoptionTail(server.db,back);
    const final=await listCanvasEntities(server.db,boardId,actorId);
    assert.deepEqual(final,original.map(row=>[child,sibling].includes(row.id)?{...row,version:3,updatedBy:actorId,payload:{...row.payload,version:3,...(row.id===child?{label:newLabel,content:newContent}:{})}}:row));
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,back),{...backReceipt,replayed:true});
    const beforeNew=await snapshot();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...back,previousCapturedSeq:6,previous:final.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:7,requestId:"new_participant",entities:mutate(back.entities,untouched,{parentId:to})}),CanvasInvalid);
    assert.deepEqual(await snapshot(),beforeNew);
    console.log("WAVE108_NESTED_TEXT_TRANSACTION_PASS",JSON.stringify({versions:[2,2],backVersions:[3,3],immutableRows:6,exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
