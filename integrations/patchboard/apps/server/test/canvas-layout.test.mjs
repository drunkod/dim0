import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import templates from "@patchboard/jazz-schema/canvas-note-templates.json" with { type: "json" };
import { createCanvasFolder, createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { createCanvasLink } from "../src/canvas-link-create.ts";
import { createCanvasEntity, getCanvasEntity, CanvasConflict, CanvasPermissionDenied, CanvasInvalid } from "../src/canvas-entity-service.ts";
import { arrangeCanvasNotes, canvasArrangeIdentity, canvasCardGeometry } from "../src/canvas-layout.ts";
import { CanvasPatchRequestConflict } from "../src/canvas-versioned-patch.ts";
import { installGrantAdmissionLedger, admitVerifiedMcpGrant } from "../src/account-adapters/grant-admission.ts";
import { beginProtectedMcpWriteLease, reconcileTerminatedCanvasWriteLease } from "../src/account-adapters/grant-write-drain.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
test("shared layout previews then commits exact coordinates with atomic versions and receipt",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-layout-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const sql=new DatabaseSync(":memory:");
  const db=server.db,boardId=randomUUID(),owner=randomUUID(),viewer=randomUUID();
  const placement=(title,parent_id=null)=>({id:randomUUID(),title,x:5,y:8,parent_id});
  const note=(title,note_type="rectangle",parent_id=null)=>createTypedCanvasNote(db,boardId,owner,{...placement(title,parent_id),markdown:title,note_type});
  const read=id=>getCanvasEntity(db,boardId,viewer,id);
  const targets=entities=>entities.map(({id,version})=>({entity_id:id,expected_version:version}));
  const run=(input,actor=owner)=>arrangeCanvasNotes(db,boardId,actor,input);
  try{
    await db.insert(app.boards,{title:"Layout",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const folder=await createCanvasFolder(db,boardId,owner,placement("Folder"));
    const a=await note("A","sheet"),b=await note("B"),c=await note("C"),nested=await note("Nested","rectangle",folder.id);
    const link=await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:a.id,target_id:b.id});
    const input={entities:targets([a,b,c]),direction:"LR",request_id:randomUUID(),preview:false};
    await assert.rejects(()=>run({...input,entities:targets([a,nested])}),CanvasInvalid);
    await assert.rejects(()=>run(input,viewer),CanvasPermissionDenied);
    const preview=await run({...input,preview:true});
    assert.equal(preview.preview,true);
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,0);
    for(const old of [a,b,c])assert.deepEqual(await read(old.id),old);
    const boxes=preview.entities.map(e=>e.bounds);
    for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
      const a=boxes[i],b=boxes[j];
      assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,"selected bounds do not overlap");
    }
    sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
    installGrantAdmissionLedger(sql);
    const grant={id:randomUUID(),userId:owner,clientId:"layout-test",boardId};
    sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms) VALUES(?,?,?,?,?)").run(grant.id,grant.userId,grant.clientId,grant.boardId,Date.now());
    const admission=admitVerifiedMcpGrant(sql,grant,new Set(["board:read","board:write"]));
    const identity=canvasArrangeIdentity(boardId,owner,input);
    const lease=beginProtectedMcpWriteLease(sql,admission,grant,{tool:"arrange_notes",identity});
    assert.ok(lease);
    assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,db,lease.id,{workerTerminated:true}),{status:"NO_RECEIPT",settled:false});
    const receipt=await run(input);
    assert.deepEqual(receipt.bounds,preview.bounds);
    for(const old of [a,b,c]){
      const next=receipt.entities.find(e=>e.id===old.id);
      assert.deepEqual(next.position,preview.entities.find(e=>e.id===old.id).position);
      const actual=await read(old.id);
      assert.equal(actual.version,next.version);
      assert.deepEqual(actual.payload,{...old.payload,version:next.version,properties:{...old.payload.properties,nodePosition:{...old.payload.properties.nodePosition,position:next.position}}});
    }
    assert.deepEqual(await read(link.id),link);
    assert.deepEqual(await read(nested.id),nested);
    assert.deepEqual(await run({...input,entities:[...input.entities].reverse()}),{...receipt,replayed:true});
    await assert.rejects(()=>run({...input,request_id:randomUUID()}),CanvasConflict);
    await assert.rejects(()=>run({...input,direction:"TB"}),CanvasPatchRequestConflict);
    assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,db,lease.id,{workerTerminated:true}),{status:"PROVED_COMMITTED",settled:true});
    const anchored={entities:targets([await note("D"),await note("E")]),direction:"TB",placement:"below_content",request_id:randomUUID(),preview:false};
    const anchoredPreview=await run({...anchored,preview:true});
    const anchoredReceipt=await run(anchored);
    assert.deepEqual(anchoredReceipt.bounds,anchoredPreview.bounds);
    assert.ok(anchoredReceipt.bounds.y>=receipt.bounds.y+receipt.bounds.h+80-1e-8);
    assert.deepEqual(await run(anchored),{...anchoredReceipt,replayed:true});
    await assert.rejects(()=>run({...anchored,placement:undefined}),CanvasPatchRequestConflict);
  }finally{sql.close();await server.close();await rm(path,{recursive:true,force:true});}
});

test("shared geometry contract uses exact card bounds and replays layout",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-layout-geometry-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const db=server.db,boardId=randomUUID(),owner=randomUUID(),viewer=randomUUID();
  const placement=(title,parent_id=null)=>({id:randomUUID(),title,x:5,y:8,parent_id});
  const read=id=>getCanvasEntity(db,boardId,viewer,id);
  const targets=entities=>entities.map(({id,version})=>({entity_id:id,expected_version:version}));
  const run=(input,actor=owner)=>arrangeCanvasNotes(db,boardId,actor,input);
  const close=(actual,expected,message)=>{
    for(const key of ["x","y","w","h"])assert.ok(Math.abs(actual[key]-expected[key])<=1e-8,`${message} ${key}: ${actual[key]} != ${expected[key]}`);
  };
  const corners=(x,y,w,h,angle,extraHeight=0)=>{
    const theta=angle*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta),cx=w/2,cy=h/2;
    const points=[[0,0],[w,0],[0,h+extraHeight],[w,h+extraHeight]].map(([px,py])=>({
      x:x+cx+(px-cx)*c-(py-cy)*s,y:y+cy+(px-cx)*s+(py-cy)*c,
    }));
    const left=Math.min(...points.map(p=>p.x)),top=Math.min(...points.map(p=>p.y));
    return {x:left,y:top,w:Math.max(...points.map(p=>p.x))-left,h:Math.max(...points.map(p=>p.y))-top};
  };
  const union=boxes=>{
    const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
    return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};
  };
  const separated=(a,b)=>a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y;
  try{
    await db.insert(app.boards,{title:"Layout geometry",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const folder=await createCanvasFolder(db,boardId,owner,placement("Layout geometry fixture"));
    const makeSheet=async(title,body,x,y,width,height,angle)=>{
      const id=randomUUID(),template=structuredClone(templates.sheet);
      const payload={...template,id,graphUid:boardId,version:1,parentId:folder.id,label:{markdown:title},content:{markdown:body},
        style:{...template.style,angle},properties:{...template.properties,
          nodePosition:{...template.properties.nodePosition,position:{x,y}},
          nodeSize:{...template.properties.nodeSize,size:{width,height}},
        }};
      return createCanvasEntity(db,{boardId,actorId:owner,kind:"node",payload});
    };
    const a=await makeSheet("Captioned layout card","Layout card A",0,0,320,240,0);
    const b=await makeSheet("Rotated layout card","Layout card B",70,20,300,220,25);
    const c=await makeSheet("Unselected neighbor","Layout neighbor",760,20,280,200,0);
    const ab=await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:a.id,target_id:b.id});
    const bc=await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:b.id,target_id:c.id});
    const originals=[folder,a,b,c,ab,bc],selected=[a,b];
    const input={entities:targets(selected),direction:"LR",request_id:randomUUID(),preview:true};
    const beforeReceipts=await db.all(app.canvasBatchReceipts.where({boardId}));assert.equal(beforeReceipts.length,0);
    const preview=await run(input);
    assert.equal(preview.preview,true);
    for(const entity of originals)assert.deepEqual(await read(entity.id),entity);
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,beforeReceipts.length);

    const expected=selected.map(entity=>{
      const p=preview.entities.find(e=>e.id===entity.id).position,s=entity.payload.properties.nodeSize.size;
      return {id:entity.id,box:corners(p.x,p.y,s.width,s.height,entity.payload.style.angle)};
    });
    assert.equal(preview.entities.length,2);
    for(const e of preview.entities){
      const g=expected.find(row=>row.id===e.id);
      close(e.bounds,g.box,`predicted server bounds for ${e.id}`);
    }
    close(preview.bounds,union(expected.map(e=>e.box)),"predicted preview union");
    assert.ok(separated(preview.entities[0].bounds,preview.entities[1].bounds),"selected predicted bounds do not overlap");

    const committed=await run({...input,preview:false});
    assert.equal(committed.preview,false);
    close(committed.bounds,preview.bounds,"commit union matches preview");
    for(const old of selected){
      const next=committed.entities.find(e=>e.id===old.id),previewed=preview.entities.find(e=>e.id===old.id);
      assert.deepEqual(next.position,previewed.position);
      assert.deepEqual(next.bounds,previewed.bounds);
      assert.equal(next.version,old.version+1,"each selected node moves and increments exactly once");
      const actual=await read(old.id),newPosition=next.position;
      assert.equal(actual.version,old.version+1);
      assert.deepEqual(actual,{...old,version:old.version+1,updatedBy:owner,
        payload:{...old.payload,version:old.version+1,properties:{...old.payload.properties,
          nodePosition:{...old.payload.properties.nodePosition,position:newPosition}}}});
    }
    assert.notDeepEqual(committed.entities.find(e=>e.id===a.id).position,a.payload.properties.nodePosition.position);
    assert.notDeepEqual(committed.entities.find(e=>e.id===b.id).position,b.payload.properties.nodePosition.position);
    for(const entity of [folder,c,ab,bc])assert.deepEqual(await read(entity.id),entity);

    const actualBoxes=expected.map(({id})=>{
      const e=committed.entities.find(row=>row.id===id),old=selected.find(row=>row.id===id);
      const s=old.payload.properties.nodeSize.size;
      return {id,box:corners(e.position.x,e.position.y,s.width,s.height,old.payload.style.angle)};
    });
    assert.ok(separated(actualBoxes[0].box,actualBoxes[1].box),"actual-sized card AABBs do not overlap");
    for(const row of actualBoxes)close(committed.entities.find(e=>e.id===row.id).bounds,row.box,"committed card bounds");

    const receiptsAfterCommit=await db.all(app.canvasBatchReceipts.where({boardId}));
    assert.equal(receiptsAfterCommit.length,beforeReceipts.length+1);
    const afterCommit=await Promise.all(originals.map(entity=>read(entity.id)));
    const replay=await run({...input,entities:[...input.entities].reverse(),preview:false});
    assert.deepEqual(replay,{...committed,replayed:true});
    for(const entity of afterCommit)assert.deepEqual(await read(entity.id),entity);
    assert.equal((await db.all(app.canvasEntities.where({boardId,deleted:false}))).length,originals.length);
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,receiptsAfterCommit.length);
    for(const entity of selected)assert.equal((await read(entity.id)).version,entity.version+1,"replay does not mutate node versions");
    await assert.rejects(()=>run({...input,preview:false,request_id:randomUUID()}),CanvasConflict);
    await assert.rejects(()=>run({...input,preview:false,direction:"TB"}),CanvasPatchRequestConflict);
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,receiptsAfterCommit.length);
    const legacyInput={...input,entities:committed.entities.map(({id,version})=>({entity_id:id,expected_version:version})),request_id:randomUUID()};
    const legacyIdentity=canvasArrangeIdentity(boardId,owner,legacyInput);
    const legacyEntities=committed.entities.map(entity=>{
      const old=selected.find(row=>row.id===entity.id),size=old.payload.properties.nodeSize.size;
      return {...entity,bounds:corners(entity.position.x,entity.position.y,size.width,size.height,old.payload.style.angle,68)};
    });
    const legacy={receiptId:legacyIdentity.receiptId,entities:legacyEntities,replayed:true,preview:false,
      bounds:union(legacyEntities.map(e=>e.bounds))};
    await db.insert(app.canvasBatchReceipts,{boardId,actorId:owner,requestId:legacyInput.request_id,
      operation:"arrange",fingerprint:legacyIdentity.fingerprint,committedEntities:legacyEntities},{id:legacyIdentity.receiptId}).wait({tier:"global"});
    const beforeLegacyReplay=await Promise.all(originals.map(entity=>read(entity.id)));
    assert.deepEqual(await run({...legacyInput,preview:false}),legacy);
    for(let i=0;i<originals.length;i++)assert.deepEqual(await read(originals[i].id),beforeLegacyReplay[i]);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("canvas card geometry rotates plain synthetic card entities",()=>{
  const types=["folder","sheet","applet","mini-app","widget","code-sandbox","document","rectangle"];
  const close=(actual,expected)=>{for(const key of ["x","y","w","h"])assert.ok(Math.abs(actual[key]-expected[key])<=1e-8,`${key}: ${actual[key]} != ${expected[key]}`);};
  for(const type of types)for(const angle of [0,25]){
    const entity={id:"synthetic",kind:"node",version:1,updatedBy:"00000000-0000-4000-8000-000000000000",
      payload:{type:"note",style:{type,angle},properties:{nodePosition:{position:{x:13,y:-7}},nodeSize:{size:{width:123,height:77}}}}};
    const rad=angle*Math.PI/180,w=Math.abs(123*Math.cos(rad))+Math.abs(77*Math.sin(rad)),h=Math.abs(123*Math.sin(rad))+Math.abs(77*Math.cos(rad));
    const actual=canvasCardGeometry(entity);
    close({x:actual.x+actual.dx,y:actual.y+actual.dy,w:actual.w,h:actual.h},{x:13+123/2-w/2,y:-7+77/2-h/2,w,h});
  }
});

test("below_content uses rotated on-scene cards and ignores off-scene Sheets",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-layout-below-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const db=server.db,boardId=randomUUID(),owner=randomUUID();
  const placement=(title,x=0,y=0,parent_id=null)=>({id:randomUUID(),title,x,y,parent_id});
  const makeSheet=async(title,x,y,width,height,angle,sheetParentId)=>{
    const id=randomUUID(),template=structuredClone(templates.sheet);
    return createCanvasEntity(db,{boardId,actorId:owner,kind:"node",payload:{...template,id,graphUid:boardId,version:1,
      label:{markdown:title},content:{markdown:title},...(sheetParentId?{sheetParentId}:{}),style:{...template.style,angle},properties:{...template.properties,
        nodePosition:{...template.properties.nodePosition,position:{x,y}},nodeSize:{...template.properties.nodeSize,size:{width,height}}}}});
  };
  try{
    await db.insert(app.boards,{title:"Below",ownerId:owner},{id:boardId}).wait({tier:"global"});
    const existing=await makeSheet("Existing",100,200,300,120,25,undefined);
    const offscene=await makeSheet("Off scene",20,1_000_000,900,900,0,existing.id);
    const offsceneSibling=await makeSheet("Off scene sibling",40,1_000_100,700,700,0,existing.id);
    const a=await createTypedCanvasNote(db,boardId,owner,{...placement("A",0,0),markdown:"A",note_type:"rectangle"});
    const b=await createTypedCanvasNote(db,boardId,owner,{...placement("B",10,0),markdown:"B",note_type:"rectangle"});
    const theta=25*Math.PI/180;const expectedBottom=200+120/2+Math.abs(300/2*Math.sin(theta))+Math.abs(120/2*Math.cos(theta));
    const run=input=>arrangeCanvasNotes(db,boardId,owner,input);
    const input={entities:[a,b].map(({id,version})=>({entity_id:id,expected_version:version})),direction:"TB",placement:"below_content",request_id:randomUUID(),preview:true};
    const preview=await run(input);
    assert.ok(Math.abs(Math.min(...preview.entities.map(e=>e.bounds.y))-(expectedBottom+80))<1e-8);
    assert.ok(preview.entities.every(e=>e.position.y<offscene.payload.properties.nodePosition.position.y));
    await assert.rejects(()=>arrangeCanvasNotes(db,boardId,owner,{...input,entities:[offscene,offsceneSibling].map(({id,version})=>({entity_id:id,expected_version:version}))}),CanvasInvalid);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
