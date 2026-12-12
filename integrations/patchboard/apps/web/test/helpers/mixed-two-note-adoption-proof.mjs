import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function mixedTwoNoteAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
  const opt={timeout:30000},title="Mixed two-note adoption tail rehearsal",fileName="Mixed research.md";
  const passage="The mixed quasar passage remains reproducible.";
  const dir=origin+"/boards",endpoint="**/patchboard-private/api/boards/adopt";
  let a=owner.page,b,reader,first,receipt,releaseCommit,tailCommand,tailReceipt,tailReplay;
  const initialBodies=["Before mixed tail A","Before mixed tail B"],editedBodies=["After mixed tail A","After mixed tail B"],count=5;
  const gate=new Promise(resolve=>{releaseCommit=resolve});
  const edit=async(target,body,existing)=>{
    if(existing)await target.getByText(existing,{exact:true}).dblclick();
    else await target.getByText("Empty sheet",{exact:true}).dblclick();
    const editor=target.locator(".ProseMirror[contenteditable=true]");
    await editor.click();await editor.press("ControlOrMeta+a");await editor.press("Backspace");await editor.fill(body);
    await expect(editor).toHaveText(body,opt);await editor.press("Escape");await expect(target.getByText(body,{exact:true})).toBeVisible(opt);
  };
  const list=()=>a.getByRole("list",{name:"On this device"});
  /** Read durable board records and board-indexed document content from local storage. */
  const readLocal=(store,id)=>a.evaluate(async({store,id})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{return await new Promise((resolve,reject)=>{
      const s=db.transaction(store,"readonly").objectStore(store);
      const r=store==="oplog"?s.getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])):
        store==="documents"||store==="chunks"?s.index("by-board").getAll(IDBKeyRange.only(id)):s.get(id);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    })}finally{db.close()}
  },{store,id});
  /** Reconstruct durable image nodes from the snapshot and operation tail. */
  const captureLocalImages=async id=>{
    const snapshot=await readLocal("snapshots",id),tail=await readLocal("oplog",id);
    const nodes=new Map((snapshot?.content?.nodes??[]).map(node=>[node.id,node]));
    for(const entry of tail??[]){
      if(entry.seq<=(snapshot?.seq??0))continue;
      for(const op of entry.batch.ops??[]){
        if(op.type==="node.add")nodes.set(op.node.id,op.node);
        if(op.type==="node.remove")nodes.delete(op.id);
        if(op.type==="node.update"){
          const current=nodes.get(op.id);
          if(current)nodes.set(op.id,{...current,...op.patch,data:{...current.data,...op.patch?.data,properties:{...current.data?.properties,...op.patch?.data?.properties}}});
        }
      }
    }
    return [...nodes.values()].filter(node=>node.type==="image").map(node=>({
      id:node.id,url:node.data?.properties?.imageUrl?.image?.url??node.data?.src,
    })).filter(image=>typeof image.url==="string"&&image.url.startsWith("data:image/")).sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
  };
  /** Fetch an adopted asset as bytes while retaining its response MIME type. */
  const fetchBytes=(page,path)=>page.evaluate(async path=>{
    const response=await fetch(path,{cache:"no-store"}),bytes=new Uint8Array(await response.arrayBuffer());
    return {status:response.status,mime:response.headers.get("content-type"),base64:btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(""))};
  },path);
  try{
    await navigateStyled(a,dir);
    await list().getByText("New Board",{exact:true}).click();
    await expect(a).toHaveURL(/\/local\/.+/,opt);
    const localUrl=a.url(),id=new URL(localUrl).pathname.split("/")[2];
    const canvas=a.locator("canvas").first();await expect(canvas).toBeVisible(opt);
    const rect=await canvas.boundingBox();assert.ok(rect);
    const drags=[
      {x1:0.42,y1:0.34,x2:0.65,y2:0.59},
      {x1:0.13,y1:0.14,x2:0.36,y2:0.29},
    ];
    for(let i=0;i<drags.length;i++){
      const drag=drags[i];
      await a.getByRole("button",{name:"Note",exact:true}).click();
      await a.mouse.move(rect.x+rect.width*drag.x1,rect.y+rect.height*drag.y1);await a.mouse.down();
      await a.mouse.move(rect.x+rect.width*drag.x2,rect.y+rect.height*drag.y2,{steps:10});await a.mouse.up();
      const emptyTitle=a.getByText("Empty sheet",{exact:true});
      await expect(emptyTitle).toHaveCount(1,opt);
      await edit(a,initialBodies[i]);
      await expect.poll(async()=>JSON.stringify(await readLocal("oplog",id)),opt).toContain(initialBodies[i]);
    }
    const initialRows=await readLocal("oplog",id);
    for(const body of initialBodies)assert.ok(initialRows.some(row=>JSON.stringify(row).includes(body)));
    await a.getByRole("button",{name:"More actions",exact:true}).click();
    await a.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=a.getByRole("dialog",{name:"Upload a document"});
    await dialog.locator('input[type="file"]').setInputFiles({name:fileName,mimeType:"text/markdown",buffer:Buffer.from(passage)});
    await dialog.getByRole("button",{name:"Upload & Parse"}).click();
    await expect.poll(async()=>(await readLocal("documents",id)).length,opt).toBe(1);
    const [doc]=await readLocal("documents",id),chunks=await readLocal("chunks",id);
    assert.equal(doc.title,fileName);assert.equal(doc.pages,1);assert.equal(chunks.length,1);assert.equal(chunks[0].text,passage);
    await expect(a.getByText(fileName,{exact:true})).toBeVisible(opt);

    const drops=[
      {mime:"image/png",name:"mixed-image.png",color:"#1259af",x:0.80,y:0.35},
      {mime:"image/jpeg",name:"mixed-image.jpg",color:"#bf4218",x:0.80,y:0.66},
    ];
    for(const drop of drops){
      const dt=await a.evaluateHandle(async({mime,name,color})=>{
        const c=document.createElement("canvas");c.width=64;c.height=48;
        const ctx=c.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,64,48);ctx.fillStyle="#fff";ctx.fillRect(8,8,24,24);
        const blob=await new Promise(resolve=>c.toBlob(resolve,mime));
        const transfer=new DataTransfer();transfer.items.add(new File([blob],name,{type:mime}));return transfer;
      },drop);
      const before=(await captureLocalImages(id)).map(image=>image.id);
      await canvas.dispatchEvent("dragover",{dataTransfer:dt,clientX:rect.x+rect.width*drop.x,clientY:rect.y+rect.height*drop.y});
      await canvas.dispatchEvent("drop",{dataTransfer:dt,clientX:rect.x+rect.width*drop.x,clientY:rect.y+rect.height*drop.y});
      await expect.poll(async()=>{const current=await captureLocalImages(id);return current.length===before.length+1&&current.some(image=>!before.includes(image.id))},opt).toBe(true);
    }
    const rawImages=await captureLocalImages(id);assert.equal(rawImages.length,2);
    const images=[];
    for(const raw of rawImages){
      const match=/^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(raw.url);assert.ok(match);
      const bytes=Buffer.from(match[2],"base64");
      images.push({id:raw.id,mime:match[1],base64:match[2],sha256:createHash("sha256").update(bytes).digest("hex"),byteLength:bytes.length});
    }
    assert.deepEqual(images.map(image=>image.mime).sort(),["image/jpeg","image/png"]);
    assert.notEqual(images[0].sha256,images[1].sha256);

    await navigateStyled(a,dir);
    await list().getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
    await list().getByRole("textbox").fill(title);await list().getByRole("textbox").press("Enter");
    const card=()=>list().getByRole("button",{name:title,exact:true});
    const promote=async()=>{await card().hover();await localBoardCardAction(card(),/^(Enable|Resume) sync$/).click()};
    await a.route(endpoint,async route=>{
      first=route.request().postDataJSON();const response=await route.fetch();
      receipt={status:response.status(),body:await response.json()};await gate;await route.abort("failed").catch(()=>{});
    });
    await save("mixed-two-note-pre-adoption",{board:await readLocal("boards",id),documents:await readLocal("documents",id),chunks:await readLocal("chunks",id),snapshot:await readLocal("snapshots",id),tail:await readLocal("oplog",id)});
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    const ordinary=initialBodies.map(body=>{
      const row=first.entities.find(entity=>entity.payload.content?.markdown===body);assert.ok(row);return row;
    });
    assert.equal(new Set(ordinary.map(row=>row.payload.id)).size,2);
    assert.deepEqual(ordinary.map(row=>row.payload.version),[1,1]);
    b=await owner.context.newPage();await navigateStyled(b,localUrl);
    for(let i=0;i<ordinary.length;i++){
      await expect(b.getByText(initialBodies[i],{exact:true})).toBeVisible(opt);
      await edit(b,editedBodies[i],initialBodies[i]);
    }
    await expect.poll(async()=>JSON.stringify(await readLocal("oplog",id)),opt).toContain(editedBodies[1]);
    const tailRows=await readLocal("oplog",id);
    for(const body of editedBodies)assert.ok(tailRows.some(row=>row.seq>first.capturedSeq&&JSON.stringify(row).includes(body)));
    assert.ok(tailRows.some(row=>row.seq>first.capturedSeq));
    await b.close();b=undefined;releaseCommit();
    await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.equal(first.boardId,id);assert.equal(first.title,title);assert.match(first.requestId,/^[A-Za-z0-9_-]{1,128}$/);
    assert.equal(first.entities.length,count);assert.equal(first.image,undefined);assert.equal(first.images.length,2);
    assert.deepEqual(first.documents,[{id:doc.id,title:doc.title,pages:1,chunks:[{index:0,text:passage}]}]);
    const documentEntity=first.entities.find(row=>row.payload.id===doc.id);assert.ok(documentEntity);
    assert.equal(documentEntity.payload.type,"document");
    const sorted=[...images].sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
    assert.deepEqual(first.images.map(image=>image.entityId),sorted.map(image=>image.id));
    for(let i=0;i<sorted.length;i++){
      const sidecar=first.images[i],expected=sorted[i],entity=first.entities.find(row=>row.payload.id===expected.id);assert.ok(entity);
      assert.equal(sidecar.mime,expected.mime);assert.equal(sidecar.sha256,expected.sha256);assert.equal(sidecar.base64,expected.base64);
      assert.equal(entity.payload.properties.imageUrl.image.url,"/patchboard-private/api/assets?board_id="+id+"&asset_id="+sidecar.assetId);
    }
    assert.equal((await readLocal("boards",id)).kind,"local-only");
    const journal=await readLocal("sync_meta",id);assert.deepEqual(journal.jazzAdoption.initial,first);
    assert.deepEqual((await readLocal("documents",id)).map(row=>row.id),[doc.id]);
    assert.deepEqual((await readLocal("chunks",id)).map(row=>({index:row.index,text:row.text})),[{index:0,text:passage}]);
    assert.deepEqual(await captureLocalImages(id),sorted.map(image=>({id:image.id,url:`data:${image.mime};base64,${image.base64}`})));

    a=await restartOwner();await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);await card().hover();await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);
    const replays=[];let replayResponse;
    await a.route(endpoint,async route=>{
      replays.push(route.request().postDataJSON());const response=await route.fetch();
      replayResponse={status:response.status(),body:await response.json()};await route.fulfill({response});
    });
    await a.route(endpoint+"/reconcile",async route=>{
      tailCommand=route.request().postDataJSON();const response=await route.fetch();
      tailReceipt={status:response.status(),body:await response.json()};await route.abort("failed").catch(()=>{});
    });
    await promote();await expect.poll(()=>replayResponse?.status,opt).toBe(200);await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.deepEqual(replays,[first]);assert.equal(replayResponse.body.replayed,true);
    assert.deepEqual((await readLocal("sync_meta",id)).jazzAdoption.initial,first);assert.equal((await readLocal("boards",id)).kind,"local-only");
    assert.equal(tailReceipt?.status,200);assert.equal(tailReceipt.body.replayed,false);
    assert.deepEqual(tailCommand.initial,first);
    assert.equal(tailCommand.previousCapturedSeq,first.capturedSeq);
    assert.equal(tailCommand.entities.length,count);
    const noteIds=ordinary.map(row=>row.payload.id);
    for(let i=0;i<ordinary.length;i++)assert.equal(tailCommand.entities.find(row=>row.payload.id===noteIds[i]).payload.content.markdown,editedBodies[i]);
    const protectedIds=new Set([doc.id,...first.images.map(image=>image.entityId)]);
    for(const row of first.entities.filter(row=>protectedIds.has(row.payload.id)))assert.deepEqual(tailCommand.entities.find(next=>next.payload.id===row.payload.id),row);
    assert.deepEqual((await readLocal("sync_meta",id)).jazzAdoption.pending.command,tailCommand);
    const canonical=(await api(a,"canvas?board_id="+id)).body.entities;
    const noteVersions=noteIds.map(noteId=>canonical.find(row=>row.id===noteId).version);
    assert.deepEqual(noteVersions,[2,2]);
    assert.ok(canonical.filter(row=>protectedIds.has(row.id)).every(row=>row.version===1));

    a=await restartOwner();await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);await expect(card()).toBeVisible(opt);
    const finalReplays=[];let finalResponse;
    await a.route(endpoint,async route=>{finalReplays.push(route.request().postDataJSON());const response=await route.fetch();finalResponse={status:response.status(),body:await response.json()};await route.fulfill({response})});
    await a.route(endpoint+"/reconcile",async route=>{
      assert.deepEqual(route.request().postDataJSON(),tailCommand);const response=await route.fetch();tailReplay={status:response.status(),body:await response.json()};await route.fulfill({response});
    });
    await promote();await expect(a).toHaveURL(dir+"/"+id,opt);assert.deepEqual(finalReplays,[first]);
    assert.equal(tailReplay?.status,200);assert.equal(tailReplay.body.replayed,true);assert.equal(tailReplay.body.receiptId,tailReceipt.body.receiptId);assert.equal(tailReplay.body.snapshotHash,tailReceipt.body.snapshotHash);
    assert.equal(finalResponse.status,200);assert.equal(finalResponse.body.replayed,true);assert.equal(finalResponse.body.entityCount,count);
    assert.equal((await readLocal("boards",id)).kind,"synced");

    const assetPaths=sorted.map(image=>first.entities.find(row=>row.payload.id===image.id).payload.properties.imageUrl.image.url);
    for(const path of assetPaths)assert.equal((await fetchBytes(viewer.page,origin+path)).status,403);
    const invite=await api(a,"invite",{board_id:id,role:"viewer"});assert.equal(invite.status,201);
    const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
    assert.equal((await api(viewer.page,"join",{board_id:id,token})).status,200);
    reader=await connect(await authorize(viewer,id,"board:read","Mixed adoption independent QA"));
    const call=(name,args)=>reader.callTool({name,arguments:{board_id:id,...args}}).then(success);
    const entities=(await call("list_canvas_entities",{limit:500})).entities;assert.equal(entities.length,count);
    for(let i=0;i<noteIds.length;i++){
      const remote=await call("get_canvas_entity",{entity_id:noteIds[i]});
      assert.equal(remote.version,2);assert.equal(remote.payload.content.markdown,editedBodies[i]);
    }
    const remoteDoc=await call("get_canvas_entity",{entity_id:doc.id});
    assert.equal(remoteDoc.payload.id,doc.id);assert.equal(remoteDoc.payload.type,"document");assert.equal(remoteDoc.version,1);
    const citation=await call("doc_search",{query:"quasar"});
    assert.equal(citation.results.length,1);
    assert.deepEqual(citation.results[0],{docId:doc.id,docTitle:doc.title,chunkId:doc.id+"#0",text:passage,documentVersion:1,entityVersion:1});
    for(const image of sorted){
      const entity=await call("get_canvas_entity",{entity_id:image.id}),path=first.entities.find(row=>row.payload.id===image.id).payload.properties.imageUrl.image.url;
      assert.equal(entity.payload.id,image.id);assert.equal(entity.payload.style.type,"image");assert.equal(entity.version,1);
      assert.equal(entity.payload.properties.imageUrl.image.url,path);
    }
    assert.equal((await api(a,"boards")).body.boards.filter(row=>row.board_id===id).length,1);
    await navigateStyled(viewer.page,dir+"/"+id);
    const evidence=[];
    for(let i=0;i<sorted.length;i++){
      const image=sorted[i],read=await fetchBytes(viewer.page,origin+assetPaths[i]);
      assert.equal(read.status,200);assert.equal(read.mime,image.mime);assert.equal(read.base64,image.base64);
      assert.equal(createHash("sha256").update(Buffer.from(read.base64,"base64")).digest("hex"),image.sha256);
      await navigateStyled(viewer.page,dir+"/"+id);assert.deepEqual(await fetchBytes(viewer.page,origin+assetPaths[i]),read);
      evidence.push({entityId:image.id,assetId:first.images.find(sidecar=>sidecar.entityId===image.id).assetId,sha256:image.sha256,byteLength:image.byteLength,mime:image.mime});
    }
    assert.deepEqual((await call("list_canvas_entities",{limit:500})).entities,entities);
    const boards=(await api(a,"boards")).body.boards;assert.equal(boards.filter(row=>row.board_id===id).length,1);
    const snapshot=(await api(a,"canvas?board_id="+id)).body;
    assert.equal(snapshot.entities.filter(row=>row.payload.type==="document").length,1);
    assert.equal(snapshot.entities.filter(row=>row.payload.style?.type==="image").length,2);

    await navigateStyled(a,dir+"/"+id);
    await a.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
    await a.getByRole("button",{name:"Model settings",exact:true}).click();
    await a.getByLabel("Model ID",{exact:true}).fill("fixture-model");await a.getByLabel("Provider API key").fill("synthetic-test-key");
    await a.getByRole("button",{name:"Done",exact:true}).click();
    let turn=0;
    await a.route("https://api.openai.com/v1/chat/completions",async route=>{
      const model=route.request().postDataJSON();if(await fulfillContextSummary(route,model))return;
      let delta;
      if(turn===0){
        assert.ok(model.tools.some(tool=>tool.function.name==="doc_search"));
        delta={tool_calls:[{index:0,id:"mixed-document-read",type:"function",function:{name:"doc_search",arguments:JSON.stringify({query:"quasar"})}}]};
      }else if(turn===1){
        assert.deepEqual(JSON.parse(model.messages.at(-1).content),citation);
        delta={content:"Mixed adopted document citation parity complete."};
      }else throw new Error("Unexpected mixed model turn");
      turn++;await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await a.getByLabel("Ask this board").fill("Find and cite the mixed research");
    await a.getByRole("button",{name:"Send",exact:true}).click();
    await expect(a.getByRole("log")).toContainText("Mixed adopted document citation parity complete.",opt);assert.equal(turn,2);
    assert.equal((await api(a,"boards")).body.boards.filter(row=>row.board_id===id).length,1);
    await save("mixed-two-note-adoption-result",{
      boardId:id,documentId:doc.id,images:evidence,citation:citation.results[0],requestId:first.requestId,
      requestReplay:true,lostResponseAfterCommit:true,twoRestarts:true,secondReplayLostResponse:true,
      oneBoard:true,oneDocument:true,twoImages:true,independentViewerBytes:true,independentMcp:true,nativeMcpCitationParity:true,
      secondTabEdit:true,tailResponseLostAndReplayed:true,noteIds,noteVersions,initialBodies,editedBodies,
      tailRequestId:tailCommand.requestId,tailReceiptId:tailReceipt.body.receiptId,
    });
    console.log("MIXED_TWO_NOTE_ADOPTION_PASS",id,doc.id,JSON.stringify(evidence));
  }finally{releaseCommit?.();await b?.close();await reader?.close()}
}
