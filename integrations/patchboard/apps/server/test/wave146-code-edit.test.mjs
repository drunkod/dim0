import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createTypedCanvasNote,writeNoteInput} from "../src/canvas-note-create.ts";
import {formatCanvasEntity,formatCanvasInput} from "../src/canvas-format.ts";
import {CanvasInvalid,CanvasConflict,CanvasPermissionDenied,createCanvasEntity,updateCanvasEntity,getCanvasEntity} from "../src/canvas-entity-service.ts";
import {CanvasPatchRequestConflict} from "../src/canvas-versioned-patch.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("existing Code Sandbox source and language update matches raw storage without enabling creation or execution",async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave146-code-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path:root}),authenticate:()=>null}).ready();
  let server=await open();
  const board=randomUUID(),other=randomUUID(),owner=randomUUID(),viewer=randomUUID(),id=randomUUID(),rawId=randomUUID();
  try{
    let db=server.db;
    for(const b of [board,other])await db.insert(app.boards,{title:"Code edit",ownerId:owner},{id:b}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const ordinary=await createTypedCanvasNote(db,board,owner,{id:randomUUID(),title:"Ordinary",markdown:"Keep",x:0,y:0});
    const payload={...ordinary.payload,id,label:{markdown:"Existing code"},content:{markdown:"print(1)"},
      style:{...ordinary.payload.style,type:"code-sandbox"},
      properties:{...ordinary.payload.properties,programmingLanguage:{type:"text",text:"python"}}};
    const before=await createCanvasEntity(db,{boardId:board,actorId:owner,kind:"node",payload});
    const raw=await createCanvasEntity(db,{boardId:board,actorId:owner,kind:"node",payload:{...payload,id:rawId}});
    const source="console.log(2)\n",lang={type:"text",text:"javascript"};
    const rawNext=await updateCanvasEntity(db,{boardId:board,actorId:owner,id:rawId,expectedVersion:1,payload:{...raw.payload,version:2,content:{markdown:source},properties:{...raw.payload.properties,programmingLanguage:lang}}});
    const cmd={entity_id:id,expected_version:1,request_id:randomUUID(),patch:{code_source:source,code_language:"javascript"}};
    const get=()=>getCanvasEntity(db,board,viewer,id);
    const run=(input=cmd,actor=owner,boardId=board)=>formatCanvasEntity(db,boardId,actor,input);
    assert.equal(writeNoteInput.safeParse({id:randomUUID(),title:"Frozen",markdown:source,x:0,y:0,note_type:"code-sandbox"}).success,false);
    for(const patch of [{code_language:"not-a-language"},{code_source:"x".repeat(16001)},{code_source:"\u0000"}])assert.equal(formatCanvasInput.safeParse({...cmd,patch}).success,false);
    await assert.rejects(()=>run(cmd,viewer),CanvasPermissionDenied);
    await assert.rejects(()=>run(cmd,owner,other),CanvasPermissionDenied);
    await assert.rejects(()=>run({...cmd,entity_id:ordinary.id}),CanvasInvalid);
    assert.deepEqual(await get(),before);
    const receipt=await run();
    const next=await get();
    assert.deepEqual(next.payload,{...before.payload,version:2,content:{markdown:source},properties:{...before.payload.properties,programmingLanguage:lang}});
    assert.deepEqual(rawNext.payload,{...next.payload,id:rawId});
    assert.deepEqual(await run(),{...receipt,replayed:true});
    await assert.rejects(()=>run({...cmd,request_id:randomUUID()}),CanvasConflict);
    await assert.rejects(()=>run({...cmd,patch:{...cmd.patch,code_source:"changed"}}),CanvasPatchRequestConflict);
    await server.close();server=await open();db=server.db;
    assert.deepEqual(await get(),next);assert.deepEqual(await run(),{...receipt,replayed:true});
    console.log("WAVE146_EXISTING_CODE_EDIT_PASS",JSON.stringify({rawEquivalent:true,exactSource:true,atomicLanguage:true,viewerForeignDenied:true,frozenCreateDenied:true,staleDenied:true,changedRequestDenied:true,replay:true,restart:true,executed:false}));
  }finally{await server.close();await rm(root,{recursive:true,force:true});}
});
