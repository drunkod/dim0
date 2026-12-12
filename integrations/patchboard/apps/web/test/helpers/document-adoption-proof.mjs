import { localBoardCardAction } from "./local-board-card-actions.mjs";
import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function documentAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
  const opt={timeout:30000},title="Document adoption rehearsal",fileName="Local research.md",passage="The quasar is blue and the measurement is reproducible.";
  const dir=origin+"/boards";
  let a=owner.page,reader,first,receipt,id,visibleNodeId,documentId,stage="setup";
  const list=()=>a.getByRole("list",{name:"On this device"});
  const readAdoptionState=boardId=>a.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{return await new Promise((resolve,reject)=>{
      const tx=db.transaction(["snapshots","oplog","documents","chunks","boards"],"readonly");
      const result={};let pending=5,failed=false;
      const done=(key,value)=>{result[key]=value;if(--pending===0&&!failed)resolve(result)};
      const fail=()=>{if(!failed){failed=true;reject(tx.error||new Error("IndexedDB proof read failed"))}};
      tx.onerror=fail;tx.onabort=fail;
      const snapshot=tx.objectStore("snapshots").get(boardId);
      snapshot.onsuccess=()=>done("snapshot",snapshot.result);
      snapshot.onerror=fail;
      const oplog=tx.objectStore("oplog").getAll(IDBKeyRange.bound([boardId,0],[boardId,Number.MAX_SAFE_INTEGER]));
      oplog.onsuccess=()=>done("oplog",oplog.result);
      oplog.onerror=fail;
      const documents=tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId));
      documents.onsuccess=()=>done("documents",documents.result);
      documents.onerror=fail;
      const chunks=tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId));
      chunks.onsuccess=()=>done("chunks",chunks.result);
      chunks.onerror=fail;
      const board=tx.objectStore("boards").get(boardId);
      board.onsuccess=()=>done("board",board.result);
      board.onerror=fail;
    })}finally{db.close()}
  },boardId);
  const reconstructNodes=({snapshot,oplog},boardId)=>{
    const nodes=new Map((snapshot?.content?.nodes??[]).map(node=>[String(node.id),node]));
    const baseSeq=snapshot?.seq??0;
    const batches=[...oplog].filter(row=>row.seq>baseSeq).sort((x,y)=>{
      const sx=x.serverSeq??Number.MAX_SAFE_INTEGER,sy=y.serverSeq??Number.MAX_SAFE_INTEGER;
      return sx!==sy?sx-sy:x.seq-y.seq;
    });
    for(const row of batches)for(const op of row.batch.ops??[]){
      if(op.type==="node.add")nodes.set(String(op.node.id),op.node);
      else if(op.type==="node.remove")nodes.delete(String(op.node.id));
      else if(op.type==="node.update"){
        const key=String(op.id),current=nodes.get(key);
        if(current)nodes.set(key,{...current,...op.patch,id:current.id,data:op.patch?.data?{...current.data,...op.patch.data}:current.data});
      }
    }
    return {nodes:[...nodes.values()],baseSeq,oplogSeqs:oplog.map(row=>row.seq).sort((x,y)=>x-y),boardId};
  };
  const persistFailure=async error=>{
    try{await save("document-adoption-failure",{stage,error:String(error?.stack||error),boardId:id,documentId,visibleNodeId,immediateNavigation:true})}catch{}
  };
  const endpoint="**/patchboard-private/api/boards/adopt";
  try{
    stage="create-board";
    await navigateStyled(a,dir);
    await list().getByText("New Board",{exact:true}).click();
    await expect(a).toHaveURL(/\/local\/.+/,opt);
    id=new URL(a.url()).pathname.split("/")[2];
    await a.getByRole("button",{name:"More actions",exact:true}).click();
    await a.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=a.getByRole("dialog",{name:"Upload a document"});
    await dialog.locator('input[type="file"]').setInputFiles({name:fileName,mimeType:"text/markdown",buffer:Buffer.from(passage)});
    await dialog.getByRole("button",{name:"Upload & Parse"}).click();
    await expect(a.locator("[data-sonner-toast]").filter({hasText:/Document parsed\./})).toBeVisible(opt);
    const nodeRoot=a.locator('[data-document-id]');
    const matchingRoot=nodeRoot.filter({has:a.getByText(fileName,{exact:true})});
    await expect(matchingRoot).toHaveCount(1,opt);
    await expect(matchingRoot).toBeVisible(opt);
    visibleNodeId=await matchingRoot.getAttribute("data-document-id");
    assert.ok(visibleNodeId,"Visible document root is missing data-document-id");
    stage="immediate-navigation-durability-capture";
    await navigateStyled(a,dir);
    const durable=await readAdoptionState(id);
    const reconstruction=reconstructNodes(durable,id);
    const durableDocuments=durable.documents,durableChunks=durable.chunks;
    const document=durableDocuments.length===1?durableDocuments[0]:undefined;
    documentId=document?.id;
    const durableNodes=reconstruction.nodes.filter(node=>node.type==="document");
    const durableNode=durableNodes.find(node=>String(node.id)===String(documentId));
    const proof={boardId:id,documentId,visibleNodeId,persistedNodeId:durableNode?String(durableNode.id):undefined,
      snapshotSeq:durable.snapshot?.seq??0,oplogSeqs:reconstruction.oplogSeqs,title:document?.title,
      chunks:durableChunks.map(chunk=>({chunkId:chunk.chunkId,docId:chunk.docId,index:chunk.index,text:chunk.text})),
      navigationBoundary:"upload-success-and-visible-node-to-hard-navigation",immediateNavigation:true,
      completedNodeType:durableNode?.type,completedStatus:durableNode?.data?.properties?.status?.value,
      documentNodeCount:durableNodes.length,boardKind:durable.board?.kind};
    await save("document-adoption-immediate-navigation",proof);
    assert.equal(durableDocuments.length,1);
    assert.equal(visibleNodeId,documentId);
    assert.equal(documentId,durableNode?.id);
    assert.equal(document?.title,fileName);assert.equal(document?.pages,1);
    assert.equal(durableChunks.length,1);assert.equal(durableChunks[0].chunkId,documentId+"#0");
    assert.equal(durableChunks[0].docId,documentId);assert.equal(durableChunks[0].index,0);assert.equal(durableChunks[0].text,passage);
    assert.equal(durableNode?.type,"document");assert.equal(durableNode?.data?.properties?.status?.value,"completed");
    assert.equal((durableNode?.data?.label?.markdown??"").trim(),fileName);assert.equal(durableNodes.length,1);
    assert.equal(durable.board?.kind,"local-only");
    stage="rename-and-promote";
    await list().getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
    await list().getByRole("textbox").fill(title);await list().getByRole("textbox").press("Enter");
    const card=()=>list().getByRole("button",{name:title,exact:true});
    const promote=async()=>{await card().hover();await localBoardCardAction(card(),/^(Enable|Resume) sync$/).click()};
    await a.route(endpoint,async route=>{
      first=route.request().postDataJSON();const response=await route.fetch();
      receipt={status:response.status(),body:await response.json()};
      await route.abort("failed").catch(()=>{});
    });
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.equal(first.boardId,id);
    assert.equal(first.entities.length,1);
    assert.equal(first.entities[0].payload.id,documentId);
    assert.deepEqual(first.documents,[{id:documentId,title:fileName,pages:1,chunks:[{index:0,text:passage}]}]);
    assert.equal((await readAdoptionState(id)).board.kind,"local-only");
    stage="restart-and-replay";
    a=await restartOwner();
    await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);
    await card().hover();await expect(localBoardCardAction(card(),"Resume sync")).toBeVisible(opt);
    const replays=[];let replayResponse;
    await a.route(endpoint,async route=>{
      replays.push(route.request().postDataJSON());const response=await route.fetch();
      replayResponse={status:response.status(),body:await response.json()};await route.fulfill({response});
    });
    await promote();await expect(a).toHaveURL(dir+"/"+id,opt);
    assert.deepEqual(replays,[first]);assert.equal(replayResponse.status,200);assert.equal(replayResponse.body.replayed,true);
    assert.equal((await readAdoptionState(id)).board.kind,"synced");
    stage="independent-viewer-citation";
    const issued=await api(a,"invite",{board_id:id,role:"viewer"});assert.equal(issued.status,201);
    const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
    assert.equal((await api(viewer.page,"join",{board_id:id,token})).status,200);
    reader=await connect(await authorize(viewer,id,"board:read","Adopted document independent QA"));
    const call=(name,args)=>reader.callTool({name,arguments:{board_id:id,...args}}).then(success);
    const entity=await call("get_canvas_entity",{entity_id:documentId});
    assert.equal(entity.payload.id,documentId);assert.equal(entity.payload.type,"document");assert.equal(entity.version,1);
    const citation=await call("doc_search",{query:"quasar"});
    assert.equal(citation.results.length,1);
    assert.deepEqual(citation.results[0],{docId:documentId,docTitle:fileName,chunkId:documentId+"#0",text:passage,documentVersion:1,entityVersion:1});
    assert.equal((await api(a,"boards")).body.boards.filter(row=>row.board_id===id).length,1);
    const snapshot=(await api(a,"canvas?board_id="+id)).body;
    assert.equal(snapshot.entities.filter(row=>row.payload.type==="document").length,1);
    stage="native-assistant-citation";
    await navigateStyled(a,dir+"/"+id);
    await a.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
    await a.getByRole("button",{name:"Model settings",exact:true}).click();
    await a.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await a.getByLabel("Provider API key").fill("synthetic-test-key");
    await a.getByRole("button",{name:"Done",exact:true}).click();
    let turn=0;
    await a.route("https://api.openai.com/v1/chat/completions",async route=>{
      const model=route.request().postDataJSON();
      if(await fulfillContextSummary(route,model))return;
      let delta;
      if(turn===0){
        assert.ok(model.tools.some(tool=>tool.function.name==="doc_search"));
        delta={tool_calls:[{index:0,id:"adopted-document-read",type:"function",function:{name:"doc_search",arguments:JSON.stringify({query:"quasar"})}}]};
      }else if(turn===1){
        assert.deepEqual(JSON.parse(model.messages.at(-1).content),citation);
        delta={content:"Adopted document citation parity complete."};
      }else throw new Error("Unexpected document model turn");
      turn++;
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await a.getByLabel("Ask this board").fill("Find and cite the adopted research");
    await a.getByRole("button",{name:"Send",exact:true}).click();
    await expect(a.getByRole("log")).toContainText("Adopted document citation parity complete.",opt);
    assert.equal(turn,2);
    await save("document-adoption-result",{boardId:id,documentId,visibleNodeId,durableNodeId:proof.persistedNodeId,chunkId:citation.results[0].chunkId,passage,requestReplay:true,lostResponseAfterCommit:true,processRestart:true,oneBoard:true,oneDocument:true,nativeMcpCitationParity:true,immediateNavigation:true,snapshotSeq:proof.snapshotSeq,oplogSeqs:proof.oplogSeqs});
    console.log("DOCUMENT_ADOPTION_PASS",id,documentId);
  }catch(error){
    await persistFailure(error);
    throw error;
  }finally{await reader?.close()}
}
