import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import templates from "@patchboard/jazz-schema/canvas-note-templates.json" with {type:"json"};
import {createTypedCanvasNote,createCanvasFolder,markdownNoteTypes,writeNoteInput} from "../src/canvas-note-create.ts";
import {CanvasWidgetInvalid} from "../src/canvas-widget-source.ts";
import {patchCanvasMarkdown,canvasPatchOperationIdentity,CanvasPatchRequestConflict,canvasFieldPatchSchema} from "../src/canvas-versioned-patch.ts";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,createCanvasEntity,updateCanvasEntity,getCanvasEntity} from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("typed legacy HTML widgets preserve original raw storage, scope, exact source and receipt replay",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave144-widget-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const board=randomUUID(),other=randomUUID(),owner=randomUUID(),editor=randomUUID(),viewer=randomUUID(),outsider=randomUUID();
  const id=randomUUID(),rawId=randomUUID();
  const html='<section><h2>Original widget</h2><button id="b">Count</button><output id="o">0</output></section><script>document.getElementById("b").onclick=()=>document.getElementById("o").textContent="1"</script>';
  const updated=html.replace("Original widget","Edited widget");
  const input={id,title:"Widget",note_type:"widget",markdown:html,x:20,y:30};
  const get=(db,entityId=id,actor=viewer)=>getCanvasEntity(db,board,actor,entityId);
  try{
    let db=server.db;
    for(const b of [board,other])await db.insert(app.boards,{title:"Widget parity",ownerId:owner},{id:b}).wait({tier:"global"});
    const editorMember=await db.insert(app.boardMembers,{boardId:board,userId:editor,role:"editor"}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const folder=await createCanvasFolder(db,board,owner,{id:randomUUID(),title:"Local widgets",x:0,y:0});
    const foreign=await createCanvasFolder(db,other,owner,{id:randomUUID(),title:"Other board",x:0,y:0});
    assert.equal(markdownNoteTypes.includes("widget"),false);
    for(const note_type of ["mini-app","code-sandbox"])
      assert.equal(writeNoteInput.safeParse({...input,note_type}).success,false);
    for(const markdown of ["","   ","plain markdown","\u0000<section>bad</section>","x".repeat(16001)]){
      await assert.rejects(()=>createTypedCanvasNote(db,board,owner,{...input,markdown}),CanvasInvalid);
      assert.equal(await get(db),null);
    }
    await assert.rejects(()=>createTypedCanvasNote(db,board,viewer,input),CanvasPermissionDenied);
    await assert.rejects(()=>createTypedCanvasNote(db,board,outsider,input),CanvasPermissionDenied);
    await assert.rejects(()=>createTypedCanvasNote(db,board,owner,{...input,parent_id:foreign.id}),CanvasPermissionDenied);
    const typed=await createTypedCanvasNote(db,board,editor,{...input,parent_id:folder.id});
    assert.equal(typed.version,1);assert.equal(typed.updatedBy,editor);assert.equal(typed.payload.parentId,folder.id);
    assert.deepEqual(typed.payload.style,templates.widget.style);
    assert.deepEqual(typed.payload.properties.nodeSize,{type:"size",size:{width:800,height:500}});
    assert.equal(typed.payload.content.markdown,html);
    assert.deepEqual(await get(db),typed);
    await assert.rejects(()=>createTypedCanvasNote(db,board,editor,input),CanvasConflict);
    // Compare the historical raw writer with the typed writer, then the
    // raw full replacement with the dedicated versioned HTML source patch.
    const raw=await createCanvasEntity(db,{boardId:board,actorId:editor,kind:"node",payload:{...typed.payload,id:rawId}});
    assert.deepEqual(raw.payload,{...typed.payload,id:rawId});
    const rawNext=await updateCanvasEntity(db,{boardId:board,actorId:editor,id:rawId,expectedVersion:1,
      payload:{...raw.payload,version:2,content:{...raw.payload.content,markdown:updated}}});
    const command={boardId:board,actorId:editor,id,expectedVersion:1,requestId:randomUUID(),patch:{widget_source:updated}};
    assert.equal(canvasPatchOperationIdentity(command).field,"content.markdown");
    assert.equal(canvasFieldPatchSchema.safeParse({widget_source:updated,content_markdown:"Body"}).success,false);
    assert.equal(canvasFieldPatchSchema.safeParse({widget_source:updated,applet_source:"<Widget/>"}).success,false);
    await assert.rejects(()=>patchCanvasMarkdown(db,{...command,actorId:viewer}),CanvasPermissionDenied);
    await assert.rejects(()=>patchCanvasMarkdown(db,{...command,boardId:other,actorId:owner}),CanvasPermissionDenied);
    await assert.rejects(()=>patchCanvasMarkdown(db,{...command,patch:{widget_source:"not HTML"}}),CanvasWidgetInvalid);
    await assert.rejects(()=>patchCanvasMarkdown(db,{...command,patch:{content_markdown:updated}}),CanvasInvalid);
    await assert.rejects(()=>patchCanvasMarkdown(db,{...command,patch:{applet_source:"<Widget/>"}}),CanvasInvalid);
    assert.deepEqual(await get(db),typed);
    const receipt=await patchCanvasMarkdown(db,command);
    assert.equal(receipt.version,2);assert.equal(receipt.updatedBy,editor);
    const next=await get(db);
    assert.deepEqual(next.payload,{...typed.payload,version:2,content:{...typed.payload.content,markdown:updated}});
    assert.deepEqual(rawNext.payload,{...next.payload,id:rawId});
    assert.deepEqual(await patchCanvasMarkdown(db,command),{...receipt,replayed:true});
    await assert.rejects(()=>patchCanvasMarkdown(db,{...command,requestId:randomUUID()}),CanvasConflict);
    await assert.rejects(()=>patchCanvasMarkdown(db,{...command,patch:{widget_source:html}}),CanvasPatchRequestConflict);
    const ordinary=await createTypedCanvasNote(db,board,owner,{...input,id:randomUUID(),note_type:"rectangle",markdown:"Ordinary body"});
    await assert.rejects(()=>patchCanvasMarkdown(db,{...command,id:ordinary.id,requestId:randomUUID()}),CanvasInvalid);
    assert.deepEqual(await get(db,ordinary.id),ordinary);
    assert.equal((await db.all(app.appletStates.where({boardId:board}))).length,0);
    assert.equal((await db.all(app.canvasPatchReceipts.where({boardId:board}))).length,1);
    await server.close();server=await open();db=server.db;
    assert.deepEqual(await get(db),next);
    assert.deepEqual(await patchCanvasMarkdown(db,command),{...receipt,replayed:true});
    await db.update(app.boardMembers,editorMember.id,{role:"viewer"}).wait({tier:"global"});
    await assert.rejects(()=>patchCanvasMarkdown(db,command),CanvasPermissionDenied);
    assert.deepEqual(await get(db),next);
    console.log("WAVE144_TYPED_WIDGET_SERVICE_PASS",JSON.stringify({rawCreate:true,rawEdit:true,exactSource:true,nativeDefaults:true,replay:true,staleDenied:true,changedRequestDenied:true,viewerDenied:true,foreignDenied:true,demotedReplayDenied:true,restart:true,sharedStateUnchanged:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
