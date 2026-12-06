import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function wave111LocalDocumentProof({owner,origin,save,markAction=()=>{},settingsProof=false}){
  const page=owner.page,opt={timeout:30000},title="Wave111 local research.md",passage="The violet sextant belongs to the local expedition.",query="sextant";
  const provider="https://api.openai.com/v1/chat/completions",requests=[];
  const observed=r=>{
    const u=new URL(r.url());
    if(u.origin===origin&&["/patchboard-private/api/document-parser","/patchboard-private/api/canvas/write-document","/patchboard-private/api/canvas/doc-search"].includes(u.pathname))requests.push(u.pathname);
  };
  let handler,modelError,turn=0;
  page.on("request",observed);
  try{
    markAction("open local dashboard");
    await navigateStyled(page,origin+"/boards");
    markAction("create local board");
    await page.getByRole("list",{name:"On this device"}).getByText("New Board",{exact:true}).click();
    await expect(page).toHaveURL(/\/local\/.+/,opt);
    const boardId=new URL(page.url()).pathname.split("/")[2],url=origin+"/local/"+boardId;
    markAction("local document picker");
    await page.getByRole("button",{name:"More actions",exact:true}).click();
    await page.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=page.getByRole("dialog",{name:"Upload a document"});
    await dialog.locator('input[type="file"]').setInputFiles({name:title,mimeType:"text/markdown",buffer:Buffer.from(passage)});
    await dialog.getByRole("button",{name:"Upload & Parse"}).click();
    await expect(page.locator("[data-sonner-toast]").filter({hasText:/Document parsed\./})).toBeVisible(opt);
    const root=()=>page.locator("[data-document-id]").filter({has:page.getByText(title,{exact:true})});
    await expect(root()).toHaveCount(1,opt);const docId=await root().getAttribute("data-document-id");assert.ok(docId);
    markAction("leave local board");
    await navigateStyled(page,origin+"/boards");
    const durable=await page.evaluate(async boardId=>{
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      try{
        const tx=db.transaction(["documents","chunks","boards"],"readonly");
        const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
        const [documents,chunks,board]=await Promise.all([
          get(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),
          get(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId))),
          get(tx.objectStore("boards").get(boardId))]);
        return {documents,chunks,board};
      }finally{db.close()}
    },boardId);
    assert.equal(durable.board.kind,"local-only");assert.equal(durable.documents.length,1);
    assert.equal(durable.documents[0].id,docId);assert.equal(durable.documents[0].title,title);
    assert.equal(durable.documents[0].pages,1);assert.equal(durable.chunks.length,1);
    const hit={chunkId:docId+"#0",docId,docTitle:title,text:passage};
    assert.equal(durable.chunks[0].chunkId,hit.chunkId);assert.equal(durable.chunks[0].text,passage);
    // Disposable browser-only model configuration; no real secret or external request.
    if(!settingsProof)await page.evaluate(()=>localStorage.setItem("dim0.byok",JSON.stringify({
      provider:"openai",llm:{openai:{apiKey:"synthetic-wave111-local",model:"fixture-model"}},
      searchEngine:"perplexity",search:{},codeKey:"",parseKey:""
    })));
    markAction("reopen local board");
    await navigateStyled(page,url);
    if(settingsProof){
      const island=page.locator('[data-coachmark="ai-island"]');
      const open=()=>island.getByRole("button",{name:"Agent settings",exact:true}).click();
      markAction("open local settings");
      await open();
      let settings=page.getByRole("dialog",{name:"Agent settings"});
      await expect(settings).toBeVisible(opt);
      await settings.getByRole("button",{name:"Model providers",exact:true}).click();
      await settings.getByRole("button",{name:"OpenAI",exact:true}).click();
      await settings.getByLabel("API key",{exact:true}).fill("synthetic-wave112-local");
      const model=settings.getByLabel("Model",{exact:true});
      await expect(model).toHaveAttribute("list",/.+/,opt);
      await model.fill("fixture-model");
      await settings.getByRole("button",{name:"Save",exact:true}).click();
      await settings.getByRole("button",{name:"General",exact:true}).click();
      await expect(settings.getByText("Core LLM (fixture-model)",{exact:true})).toBeVisible(opt);
      await expect(settings.getByRole("button",{name:"Web search",exact:true})).toHaveAttribute("aria-description","Unavailable",opt);
      await page.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt);
      markAction("reload local settings");
      await navigateStyled(page,url);await open();settings=page.getByRole("dialog",{name:"Agent settings"});
      await expect(settings.getByText("Core LLM (fixture-model)",{exact:true})).toBeVisible(opt);
      await settings.getByRole("button",{name:"Model providers",exact:true}).click();
      await expect(settings.getByLabel("Model",{exact:true})).toHaveValue("fixture-model",opt);
      await page.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt);
      markAction("offline and online local board");
      await page.context().setOffline(true);
      await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(false);
      await expect(root()).toHaveCount(1,opt);
      await page.context().setOffline(false);
      await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(true);
    }
    await expect(root()).toHaveCount(1,opt);assert.equal(await root().getAttribute("data-document-id"),docId);
    const answer="Local retrieval confirmed: "+passage+" ["+title+"]";
    handler=async route=>{
      try{
        const req=route.request().postDataJSON();if(settingsProof)assert.equal(req.model,"fixture-model");if(await fulfillContextSummary(route,req))return;
        if(!req.tools?.length){
          assert.equal(turn,2,"A tool-free derive request must follow the actual retrieval turn");
          const system=req.messages[0]?.content??"";
          const title=system.startsWith("Given the conversation below, generate a concise board name");
          const purpose=system.startsWith("You describe what a visual board is fundamentally about");
          assert.ok(title||purpose,"Unexpected tool-free local model request");
          assert.ok(!req.stream);
          await route.fulfill({json:{choices:[{message:{role:"assistant",content:title?"Local research":"A board with a local research document."},finish_reason:"stop"}]}});
          return;
        }
        assert.ok(req.tools.some(t=>t.function.name==="doc_search"));
        let delta,finish;
        if(turn===0){
          delta={tool_calls:[{index:0,id:"wave111-local-doc-search",type:"function",function:{name:"doc_search",arguments:JSON.stringify({query})}}]};finish="tool_calls";
        }else if(turn===1){
          assert.deepEqual(JSON.parse(req.messages.at(-1).content),{results:[hit]});delta={content:answer};finish="stop";
        }else throw Error("Unexpected local model turn");
        turn++;
        const chunk=(delta,finish_reason=null)=>({id:"wave111-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
        await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
      }catch(error){modelError=error;await route.abort().catch(()=>{})}
    };
    await page.route(provider,handler);
    markAction("local document search");
    const input=page.locator('[data-coachmark="ai-island"] textarea');
    await expect(input).toBeEnabled(opt);await input.fill("Find the sextant in the uploaded local document.");await input.press("Enter");
    await expect.poll(()=>turn===2||!!modelError,opt).toBe(true);if(modelError)throw modelError;
    await expect(page.getByText(answer,{exact:true})).toBeVisible(opt);
    assert.deepEqual(requests,[]);
    await save("wave111-local-document-result",{actualLocalPicker:true,markdownFixture:true,boardId,docId,chunkId:hit.chunkId,localOnly:true,reopened:true,localToolSearch:true,noCanonicalDocumentRequests:true,modelFixture:true,...(settingsProof?{actualSettings:true,manualModelPersisted:true,offlineOnline:true}:{})});
    console.log("WAVE111_LOCAL_DOCUMENT_PASS");
    return {boardId,docId,chunkId:hit.chunkId};
  }finally{page.off("request",observed);if(handler)await page.unroute(provider,handler).catch(()=>{})}
}
