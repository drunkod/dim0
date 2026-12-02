import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function documentAdoptionProof({owner,viewer,origin,api,authorize,connect,success,save,restartOwner}){
  const opt={timeout:30000},title="Document adoption rehearsal",fileName="Local research.md",passage="The quasar is blue and the measurement is reproducible.";
  const dir=origin+"/boards";
  let a=owner.page,reader,first,receipt;
  const list=()=>a.getByRole("list",{name:"On this device"});
  const readLocal=(store,id)=>a.evaluate(async({store,id})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{return await new Promise((resolve,reject)=>{const s=db.transaction(store,"readonly").objectStore(store);
      const r=store==="documents"||store==="chunks"?s.index("by-board").getAll(IDBKeyRange.only(id)):s.get(id);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
    finally{db.close()}
  },{store,id});
  const endpoint="**/patchboard-private/api/boards/adopt";
  try{
    await navigateStyled(a,dir);
    await list().getByText("New Board",{exact:true}).click();
    await expect(a).toHaveURL(/\/local\/.+/,opt);
    const id=new URL(a.url()).pathname.split("/")[2];
    await a.getByRole("button",{name:"More actions",exact:true}).click();
    await a.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=a.getByRole("dialog",{name:"Upload a document"});
    await dialog.locator('input[type="file"]').setInputFiles({name:fileName,mimeType:"text/markdown",buffer:Buffer.from(passage)});
    await dialog.getByRole("button",{name:"Upload & Parse"}).click();
    await expect.poll(async()=>(await readLocal("documents",id)).length,opt).toBe(1);
    const [doc]=await readLocal("documents",id);
    const chunks=await readLocal("chunks",id);
    assert.equal(doc.title,fileName);assert.equal(doc.pages,1);assert.equal(chunks.length,1);assert.equal(chunks[0].text,passage);
    await expect(a.getByText(fileName,{exact:true})).toBeVisible(opt);
    await navigateStyled(a,dir);
    await list().getByRole("heading",{name:"Untitled board",exact:true}).dispatchEvent("dblclick");
    await list().getByRole("textbox").fill(title);await list().getByRole("textbox").press("Enter");
    const card=()=>list().getByRole("button",{name:title,exact:true});
    const promote=async()=>{await card().hover();await card().getByRole("button",{name:/^(Enable|Resume) sync$/}).click()};
    await a.route(endpoint,async route=>{
      first=route.request().postDataJSON();const response=await route.fetch();
      receipt={status:response.status(),body:await response.json()};
      await route.abort("failed").catch(()=>{});
    });
    await promote();await expect.poll(()=>receipt?.status,opt).toBe(200);
    await expect(a.getByRole("alert")).toBeVisible(opt);
    assert.equal(first.boardId,id);
    assert.equal(first.entities.length,1);
    assert.equal(first.entities[0].payload.id,doc.id);
    assert.deepEqual(first.documents,[{id:doc.id,title:fileName,pages:1,chunks:[{index:0,text:passage}]}]);
    assert.equal((await readLocal("boards",id)).kind,"local-only");
    a=await restartOwner();
    await navigateStyled(a,dir);assert.equal((await api(a,"me")).body.signedIn,true);
    await expect(card()).toBeVisible(opt);
    await card().hover();await expect(card().getByRole("button",{name:"Resume sync",exact:true})).toBeVisible(opt);
    const replays=[];let replayResponse;
    await a.route(endpoint,async route=>{
      replays.push(route.request().postDataJSON());const response=await route.fetch();
      replayResponse={status:response.status(),body:await response.json()};await route.fulfill({response});
    });
    await promote();await expect(a).toHaveURL(dir+"/"+id,opt);
    assert.deepEqual(replays,[first]);assert.equal(replayResponse.status,200);assert.equal(replayResponse.body.replayed,true);
    assert.equal((await readLocal("boards",id)).kind,"synced");
    const issued=await api(a,"invite",{board_id:id,role:"viewer"});assert.equal(issued.status,201);
    const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
    assert.equal((await api(viewer.page,"join",{board_id:id,token})).status,200);
    reader=await connect(await authorize(viewer,id,"board:read","Adopted document independent QA"));
    const call=(name,args)=>reader.callTool({name,arguments:{board_id:id,...args}}).then(success);
    const entity=await call("get_canvas_entity",{entity_id:doc.id});
    assert.equal(entity.payload.id,doc.id);assert.equal(entity.payload.type,"document");assert.equal(entity.version,1);
    const citation=await call("doc_search",{query:"quasar"});
    assert.equal(citation.results.length,1);
    assert.deepEqual(citation.results[0],{docId:doc.id,docTitle:fileName,chunkId:doc.id+"#0",text:passage,documentVersion:1,entityVersion:1});
    assert.equal((await api(a,"boards")).body.boards.filter(row=>row.board_id===id).length,1);
    const snapshot=(await api(a,"canvas?board_id="+id)).body;
    assert.equal(snapshot.entities.filter(row=>row.payload.type==="document").length,1);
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
    await save("document-adoption-result",{boardId:id,documentId:doc.id,chunkId:citation.results[0].chunkId,passage,requestReplay:true,lostResponseAfterCommit:true,processRestart:true,oneBoard:true,oneDocument:true,nativeMcpCitationParity:true});
    console.log("DOCUMENT_ADOPTION_PASS",id,doc.id);
  }finally{await reader?.close()}
}
