import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {textCitationPdf,rasterCitationPdf} from "./pdf-document-proof.mjs";

export async function wave113LocalExecutionProof({owner,origin,save,boardId,docId,markAction=()=>{}}){
  const page=owner.page,opt={timeout:30000},url=origin+"/local/"+boardId;
  const provider="https://api.openai.com/v1/chat/completions",parallel="https://search.parallel.ai/mcp";
  const source={url:"https://example.com/fixture",title:"Fixture source",excerpts:["The provider returned a verified fixture passage."]};
  const query="Find the fixture source";
  const executionRequests=[],searches=[],errors=[],turns=[],capabilityReads=[];
  const observed=request=>{
    const u=new URL(request.url()),path=u.pathname;
    if(request.method()==="GET"&&u.origin===origin&&path==="/patchboard-private/api/assistant-web/capabilities"){capabilityReads.push(path);return}
    if(/^\/(?:ai\/(?:search|fetch|code|parse)|patchboard-private\/api\/(?:assistant-web|assistant-code|document-parser|canvas\/(?:write-document|doc-search)))(?:\/|$)/.test(path)||
       u.hostname==="api.mistral.ai"||u.hostname==="api.tavily.com")
      executionRequests.push({method:request.method(),path:path.split("?")[0]});
  };
  page.on("request",observed);
  let phase="",round=0,modelError;
  const island=page.locator('[data-coachmark="ai-island"]'),input=island.locator("textarea");
  const openSettings=async()=>{
    await island.getByRole("button",{name:"Agent settings",exact:true}).click();
    const dialog=page.getByRole("dialog",{name:"Agent settings"});
    await expect(dialog).toBeVisible(opt);return dialog;
  };
  const nav=(dialog,label)=>dialog.getByRole("button",{name:label,exact:true});
  const close=async dialog=>{await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0,opt)};
  const openPicker=async()=>{
    await page.getByRole("button",{name:"More actions",exact:true}).click();
    await page.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=page.getByRole("dialog",{name:"Upload a document"});
    await expect(dialog).toBeVisible(opt);return dialog;
  };
  const inventory=()=>page.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["documents","chunks"],"readonly");
      const read=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      const [documents,chunks]=await Promise.all([
        read(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),
        read(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId)))]);
      return {documents:documents.sort((a,b)=>a.id.localeCompare(b.id)),chunks:chunks.sort((a,b)=>a.chunkId.localeCompare(b.chunkId))};
    }finally{db.close()}
  },boardId);
  const searchHandler=async route=>{
    try{
      assert.ok(["allowed","failure"].includes(phase),"Unexpected or denied search dispatch");
      const request=route.request(),body=request.postDataJSON();
      assert.equal(request.method(),"POST");
      assert.deepEqual(body.params,{name:"web_search",arguments:{objective:query,search_queries:[query]}});
      for(const name of ["authorization","cookie","x-provider-key","x-run-id"])assert.equal(await request.headerValue(name),null);
      searches.push(phase);
      if(phase==="failure"){await route.abort("failed");return}
      await route.fulfill({json:{jsonrpc:"2.0",id:body.id,result:{structuredContent:{results:[source]}}}});
    }catch(error){errors.push(String(error));await route.abort().catch(()=>{})}
  };
  const answers={denied:"Fixture search declined.",allowed:"Fixture search approved.",failure:"Fixture provider unreachable.",local:"Local text retrieval confirmed."};
  let textHit;
  const modelHandler=async route=>{
    try{
      const req=route.request().postDataJSON();assert.equal(req.model,"fixture-model");
      if(await fulfillContextSummary(route,req))return;
      if(!req.tools?.length){
        const system=req.messages[0]?.content??"";
        const summary=system.startsWith("You maintain a running summary of an ongoing chat between a user and a board assistant.");
        const derive=system.startsWith("Given the conversation below, generate a concise board name")||system.startsWith("You describe what a visual board is fundamentally about");
        assert.ok(summary||derive,"Unexpected tool-free local model request");
        assert.ok(!req.stream);
        if(summary){
          const input=req.messages.at(-1)?.content??"";
          assert.ok(input.startsWith("Summary so far:\n")&&input.includes("\n\nNew turns:\n"),"Unexpected local summary input");
        }
        await route.fulfill({json:{choices:[{message:{role:"assistant",content:summary?"The user is verifying local document retrieval and approved provider search.":"Local fixture research."},finish_reason:"stop"}]}});
        return;
      }
      const names=req.tools.map(t=>t.function.name);
      assert.ok(names.includes("doc_search"));assert.ok(names.includes("search_notes"));
      assert.ok(!names.includes("code_interpreter"));assert.ok(!names.includes("fetch"));
      assert.equal(names.includes("web_search"),phase!=="local");
      assert.ok(!JSON.stringify(req.messages).includes("synthetic-wave113-"));
      let delta,finish;
      if(round===0){
        const name=phase==="local"?"doc_search":"web_search",args=phase==="local"?{query:"periscope"}:{query};
        delta={tool_calls:[{index:0,id:"wave113-"+phase,type:"function",function:{name,arguments:JSON.stringify(args)}}]};finish="tool_calls";
      }else if(round===1){
        const result=JSON.parse(req.messages.at(-1).content);
        if(phase==="allowed")assert.deepEqual(result,{results:[{url:source.url,title:source.title,content:source.excerpts[0]}]});
        else if(phase==="local")assert.deepEqual(result,{results:[textHit]});
        else{assert.equal(result.ok,false);assert.equal(result.tool,"web_search");assert.ok(result.message);}
        turns.push({phase,registered:names.filter(name=>["web_search","fetch","code_interpreter","doc_search","search_notes"].includes(name)),result});
        delta={content:answers[phase]};finish="stop";
      }else throw Error("Unexpected model round "+phase+" "+round);
      round++;
      const chunk=(delta,finish_reason=null)=>({id:"wave113-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
    }catch(error){modelError=error;await route.abort().catch(()=>{})}
  };
  const runTurn=async(next,decision,expectedBefore,expectedAfter)=>{
    markAction("local "+next+" turn");phase=next;round=0;
    await expect(input).toBeEnabled(opt);await input.fill("Wave113 "+next+" fixture");await input.press("Enter");
    if(decision){
      const dialog=page.getByRole("alertdialog",{name:"Allow the assistant to search the web?"});
      await expect(dialog).toBeVisible(opt);await expect(dialog).toContainText(query);
      assert.equal(searches.length,expectedBefore);
      await dialog.getByRole("button",{name:decision,exact:true}).click();
    }
    await expect.poll(()=>round===2||!!modelError||errors.length>0,opt).toBe(true);
    if(modelError)throw modelError;assert.deepEqual(errors,[]);
    await expect(page.getByText(answers[next],{exact:true})).toBeVisible(opt);
    assert.equal(searches.length,expectedAfter);
    console.log("WAVE113_LOCAL_TURN_PASS",next);
  };
  try{
    await page.route(provider,modelHandler);await page.route(parallel,searchHandler);
    await navigateStyled(page,url);
    const before=await inventory();assert.equal(before.documents.length,1);assert.equal(before.documents[0].id,docId);
    markAction("configure unsupported local providers");
    let settings=await openSettings();
    await nav(settings,"Web search").click();
    await settings.getByRole("button").filter({hasText:"Tavily"}).click();
    await settings.locator('input[type="password"]').fill("synthetic-wave113-tavily");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    await expect(nav(settings,"Web search")).toHaveAttribute("aria-description","Unavailable",opt);
    await nav(settings,"Code interpreter").click();
    await settings.locator('input[type="password"]').fill("synthetic-wave113-code");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    await expect(nav(settings,"Code interpreter")).toHaveAttribute("aria-description","Unavailable",opt);
    await expect(settings.getByText(/No supported sandbox transport/)).toBeVisible(opt);
    await nav(settings,"Documents").click();
    await settings.locator('input[type="password"]').fill("synthetic-wave113-parse");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    await expect(nav(settings,"Documents")).toHaveAttribute("aria-description","Unavailable",opt);
    await expect(settings.getByText(/browser has no device-local PDF relay/)).toBeVisible(opt);
    await close(settings);
    await expect(island.getByRole("button",{name:"Attach a PDF",exact:true})).toBeDisabled(opt);
    markAction("unavailable local text and scanned PDF");
    const jpegs=await page.evaluate(()=>["PAGE ONE DECOY","The amber lighthouse is ready."].map(text=>{
      const c=document.createElement("canvas");c.width=900;c.height=600;const ctx=c.getContext("2d");
      ctx.fillStyle="#fff";ctx.fillRect(0,0,900,600);ctx.fillStyle="#000";ctx.font="44px sans-serif";ctx.fillText(text,45,140);
      return c.toDataURL("image/jpeg",.95).split(",")[1];
    }));
    const fixtures=[{name:"Wave113 text PDF.pdf",buffer:textCitationPdf()},
      {name:"Wave113 scanned PDF.pdf",buffer:rasterCitationPdf(jpegs.map(x=>Buffer.from(x,"base64")))}];
    assert.ok(!fixtures[1].buffer.includes(Buffer.from("The amber lighthouse is ready.")));
    for(const f of fixtures){
      const dialog=await openPicker();await dialog.locator('input[type="file"]').setInputFiles({...f,mimeType:"application/pdf"});
      await expect(dialog.getByRole("button",{name:"Upload & Parse"})).toBeDisabled(opt);
      await expect(dialog.getByRole("status")).toContainText("PDF parsing requires the desktop app");
      await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
      assert.deepEqual(await inventory(),before);
    }
    assert.deepEqual(executionRequests,[]);
    console.log("WAVE113_LOCAL_PDF_GATE_PASS");
    markAction("local text import and reopen");
    const textTitle="Wave113 local expedition.txt",text="The brass periscope belongs to the expedition.";
    const dialog=await openPicker();
    await dialog.locator('input[type="file"]').setInputFiles({name:textTitle,mimeType:"text/plain",buffer:Buffer.from(text)});
    await dialog.getByRole("button",{name:"Upload & Parse",exact:true}).click();
    await expect(page.locator("[data-sonner-toast]").filter({hasText:/Document parsed\./})).toBeVisible(opt);
    const textNode=()=>page.locator("[data-document-id]").filter({has:page.getByText(textTitle,{exact:true})});
    await expect(textNode()).toHaveCount(1,opt);
    const textId=await textNode().getAttribute("data-document-id");assert.ok(textId);
    textHit={docId:textId,chunkId:textId+"#0",docTitle:textTitle,text};
    await navigateStyled(page,url);await expect(textNode()).toHaveCount(1,opt);
    const durable=await inventory();
    assert.equal(durable.documents.length,2);assert.equal(durable.chunks.length,2);
    assert.ok(durable.documents.some(doc=>doc.id===docId));
    assert.ok(durable.chunks.some(chunk=>chunk.chunkId===textHit.chunkId&&chunk.text===text));
    await runTurn("local",null,0,0);
    markAction("select direct keyless search and offline status");
    settings=await openSettings();await nav(settings,"Web search").click();
    await settings.getByRole("button").filter({hasText:"Parallel (keyless)"}).click();
    await expect(nav(settings,"Web search")).toHaveAttribute("aria-description","Available",opt);
    await expect(settings.getByRole("switch",{name:"Always allow web search"})).not.toBeChecked(opt);
    await page.context().setOffline(true);
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(false);
    await expect(nav(settings,"Web search")).toHaveAttribute("aria-description","Unavailable",opt);
    await page.context().setOffline(false);
    await expect(nav(settings,"Web search")).toHaveAttribute("aria-description","Available",opt);
    await close(settings);
    await runTurn("denied","Don't allow",0,0);
    await runTurn("allowed","Allow once",0,1);
    await runTurn("failure","Allow once",1,2);
    assert.deepEqual(searches,["allowed","failure"]);assert.deepEqual(executionRequests,[]);
    const final=await inventory();assert.deepEqual(final,durable);
    await save("wave113-local-execution-result",{actualSettings:true,manualModel:"fixture-model",keyedBrowserUnavailable:true,
      fetchUnavailable:true,codeUnavailable:true,pdfUnavailableDespiteKey:true,localPdfFixtures:fixtures.map(f=>({name:f.name,bytes:f.buffer.length,pages:2})),
      noPdfWrites:true,localTextReopened:true,markdownPreserved:true,docId,textId,chunkId:textHit.chunkId,
      offlineOnline:true,searches,turns,executionRequests,capabilityReads:capabilityReads.length,liveProvider:false,controlledProvider:true});
    console.log("WAVE113_LOCAL_EXECUTION_PASS");
  }finally{
    await page.context().setOffline(false).catch(()=>{});
    page.off("request",observed);await page.unroute(provider,modelHandler).catch(()=>{});await page.unroute(parallel,searchHandler).catch(()=>{});
  }
}
