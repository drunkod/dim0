import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const provider="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
const stream=async(route,delta,finish="stop")=>{
  const chunk=(delta,finish_reason=null)=>({id:"wave58",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
  await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
};
export async function wave58GlobalDocumentProof({owner,viewer,board,origin,api,authorize,connect,success,save}){
  const op=owner.page,vp=viewer.page,query="quasar",body="# Shared research\n\nThe quasar is blue.",title="Shared passage.md";
  const upload=async id=>{
    await navigateStyled(op,origin+"/boards/"+id);
    await expect(op.locator("[data-canvas-host]")).toBeVisible(opt);
    await op.getByRole("button",{name:"More actions",exact:true}).click();
    await op.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=op.getByRole("dialog",{name:"Upload a document"});
    await dialog.locator('input[type="file"]').setInputFiles({name:title,mimeType:"text/markdown",buffer:Buffer.from(body)});
    const uploaded=op.waitForResponse(r=>r.url().includes("/canvas/write-document")&&r.request().method()==="POST");
    await dialog.getByRole("button",{name:"Upload & Parse"}).click();
    const response=await uploaded;
    assert.equal(response.status(),201);const receipt=await response.json();
    assert.equal(receipt.version,1);assert.equal(receipt.documentVersion,1);return receipt;
  };
  const doc=await upload(board);
  const created=await api(op,"boards",{title:"Wave58 second document board"});assert.equal(created.status,201);
  const other=created.body.board_id,otherDoc=await upload(other);assert.notEqual(doc.id,otherDoc.id);
  for(const id of [board,other]){
    const invite=await api(op,"invite",{board_id:id,role:"viewer"});assert.equal(invite.status,201);
    const url=new URL(invite.body.invite_url);
    const token=new URLSearchParams(url.hash.slice(1)).get("invite")??url.searchParams.get("invite");assert.ok(token);
    assert.equal((await api(vp,"join",{board_id:id,token})).status,200);
  }
  const read=async id=>{const r=await api(vp,"canvas/doc-search",{board_id:id,query});assert.equal(r.status,200);return r.body;};
  const expected=await read(board),foreign=await read(other);
  assert.deepEqual(expected.results.map(r=>r.docId),[doc.id]);assert.deepEqual(foreign.results.map(r=>r.docId),[otherDoc.id]);
  const reader=await connect(await authorize(viewer,board,"board:read","Wave58 independent document reader"));
  const call=(name,args)=>reader.callTool({name,arguments:{board_id:board,...args}}).then(success);
  assert.deepEqual(await call("doc_search",{query}),expected);
  const first=expected.results[0];assert.equal(first.docTitle,title);assert.equal(first.documentVersion,1);assert.equal(first.entityVersion,1);assert.match(first.text,/The quasar is blue/);
  const snapshot=async id=>{const r=await api(op,"canvas?board_id="+id);assert.equal(r.status,200);return r.body.entities;};
  const before=await snapshot(board),otherBefore=await snapshot(other);
  let round=0;
  const searches=[],writes=[];
  const observed=request=>{
    const url=new URL(request.url());
    if(url.origin!==origin||request.method()!=="POST")return;
    if(url.pathname==="/patchboard-private/api/canvas/doc-search")searches.push(request.postDataJSON());
    if(url.pathname==="/patchboard-private/api/canvas/write-document"||url.pathname==="/patchboard-private/api/canvas/patch")writes.push(url.pathname);
  };
  const handler=async route=>{
    const req=route.request().postDataJSON();
    assert.deepEqual((req.tools??[]).map(t=>t.function.name).sort(),["doc_search","get_canvas_entity","search_notes"]);
    if(round++===0){
      assert.ok(req.messages.at(-1).content.includes(query));
      assert.ok(!req.messages.at(-1).content.split("<attached_board>")[0].includes(doc.id));
      return stream(route,{tool_calls:[{index:0,id:"wave58-doc-search",type:"function",function:{name:"doc_search",arguments:JSON.stringify({query})}}]},"tool_calls");
    }
    assert.equal(round,2);const result=JSON.parse(req.messages.at(-1).content);
    assert.deepEqual(result,expected);assert.ok(!JSON.stringify(result).includes(otherDoc.id));
    return stream(route,{content:"The quasar is blue. ["+first.docTitle+"; "+first.chunkId+"]"});
  };
  vp.on("request",observed);await vp.route(provider,handler);
  try{
    await navigateStyled(vp,origin+"/chats");
    await vp.getByRole("button",{name:"Model settings",exact:true}).click();
    await vp.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await vp.getByLabel("Provider API key",{exact:true}).fill("synthetic-test-key");
    await vp.getByRole("button",{name:"Done",exact:true}).click();
    const picker=vp.getByRole("combobox",{name:"Attach board",exact:true});await expect(picker).toBeEnabled(opt);await picker.selectOption(board);await expect(picker).toHaveValue(board,opt);
    const input=vp.getByLabel("Ask anything...");await expect(input).toBeEnabled(opt);await input.fill("Find and cite the "+query+" passage.");await vp.getByRole("button",{name:"Send",exact:true}).click();
    await expect(vp.getByRole("log")).toContainText(first.chunkId,opt);
    assert.equal(round,2);assert.deepEqual(searches,[{board_id:board,query}]);assert.deepEqual(writes,[]);
    const threadId=new URL(vp.url()).pathname.split("/").at(-1);
    const history=await api(vp,"assistant/threads/read?thread_id="+threadId);assert.equal(history.status,200);
    const steps=history.body.messages.flatMap(m=>m.properties.reasoning?.reasoning??[]);
    assert.deepEqual(steps.map(s=>s.name),["doc_search"]);
    await vp.reload({waitUntil:"load"});await expect(vp.getByRole("log")).toContainText(first.chunkId,opt);
    assert.deepEqual(await call("doc_search",{query}),expected);assert.deepEqual(await snapshot(board),before);assert.deepEqual(await snapshot(other),otherBefore);
    await save("wave58-global-document-result",{boardId:board,otherBoardId:other,documentId:doc.id,otherDocumentId:otherDoc.id,chunkId:first.chunkId,page:first.page??null,documentVersion:first.documentVersion,entityVersion:first.entityVersion,title:first.docTitle,actualMarkdownUploads:true,viewerReadOnly:true,independentMcp:true,exactCitation:true,sameTextOtherBoard:true,privateTrace:true,transcriptReload:true,noMutation:true,scriptedProvider:true});
    console.log("WAVE58_GLOBAL_DOCUMENT_PASS");
  }finally{vp.off("request",observed);await vp.unroute(provider,handler);await reader.close();}
}
