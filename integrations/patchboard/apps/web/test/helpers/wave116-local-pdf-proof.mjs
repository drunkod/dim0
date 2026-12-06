import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {textCitationPdf} from "./pdf-document-proof.mjs";
import {futureLocalRasterProof} from "./wave115-local-raster-future-proof.mjs";

export async function wave116LocalPdfProof({owner,origin,save,boardId,docId,markAction=()=>{}}){
  const page=owner.page,opt={timeout:60000},url=origin+"/local/"+boardId;
  const provider="https://api.openai.com/v1/chat/completions",parser="/patchboard-private/api/assistant-local-document-parser";
  const requests=[],unexpected=[],turns=[],caps=[];
  const observed=r=>{
    const u=new URL(r.url());
    if(u.origin===origin&&u.pathname===parser){
      if(r.method()==="POST")requests.push(r);
      else if(r.method()==="GET")caps.push(r);
    }
    if(u.hostname==="api.mistral.ai"||u.origin===origin&&/^\/patchboard-private\/api\/(?:document-parser|canvas\/(?:write-document|doc-search)|assistant\/threads)(?:\/|$)/.test(u.pathname))unexpected.push(u.pathname);
  };
  page.on("request",observed);
  let current=null,modelError;
  const island=page.locator('[data-coachmark="ai-island"]'),input=island.locator("textarea");
  const inventory=()=>page.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["documents","chunks"],"readonly");
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      const [documents,chunks]=await Promise.all([get(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),get(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId)))]);
      return {documents:documents.sort((a,b)=>a.id.localeCompare(b.id)),chunks:chunks.sort((a,b)=>a.chunkId.localeCompare(b.chunkId))};
    }finally{db.close()}
  },boardId);
  const modelHandler=async route=>{
    try{
      const req=route.request().postDataJSON();assert.equal(req.model,"fixture-model");
      if(await fulfillContextSummary(route,req))return;
      if(!req.tools?.length){
        const system=req.messages[0]?.content??"";
        const summary=system.startsWith("You maintain a running summary of an ongoing chat between a user and a board assistant.");
        const derive=system.startsWith("Given the conversation below, generate a concise board name")||system.startsWith("You describe what a visual board is fundamentally about");
        assert.ok(summary||derive,"Unexpected tool-free local model request");assert.ok(!req.stream);
        if(summary){const input=req.messages.at(-1)?.content??"";assert.ok(input.startsWith("Summary so far:\n")&&input.includes("\n\nNew turns:\n"))}
        await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Local raster document verification."},finish_reason:"stop"}]}});
        return;
      }
      assert.ok(current);const names=req.tools.map(t=>t.function.name);
      assert.ok(names.includes("doc_search")&&names.includes("search_notes"));assert.ok(!names.includes("fetch")&&!names.includes("code_interpreter"));
      let delta,finish;
      if(current.round===0){
        delta={tool_calls:[{index:0,id:"wave116-doc-"+turns.length,type:"function",function:{name:"doc_search",arguments:JSON.stringify({query:current.query})}}]};finish="tool_calls";
      }else if(current.round===1){
        const result=JSON.parse(req.messages.at(-1).content);
        assert.ok(result.results.some(hit=>hit.docId===current.docId&&hit.docTitle===current.title&&hit.text==="The amber lighthouse is ready."&&hit.page===2));
        current.result=result;turns.push(result);delta={content:"Raster passage verified in "+current.title};finish="stop";
      }else throw Error("Unexpected raster model round");
      current.round++;
      const chunk=(delta,finish_reason=null)=>({id:"wave116-local",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
    }catch(error){modelError=error;await route.abort().catch(()=>{})}
  };
  const searchLocalDocument=async args=>{
    current={...args,round:0};modelError=undefined;
    await expect(input).toBeEnabled(opt);await input.fill("Find the lighthouse in "+args.title);await input.press("Enter");
    await expect.poll(()=>current.round===2||!!modelError,opt).toBe(true);
    if(modelError)throw modelError;
    await expect(page.getByText("Raster passage verified in "+args.title,{exact:true})).toBeVisible(opt);
    return current.result;
  };
  const readParsedResult=async(expected=200)=>{
    const response=await page.waitForResponse(r=>new URL(r.url()).pathname===parser&&r.request().method()==="POST",{timeout:60000});
    assert.equal(response.status(),expected);
    const request=response.request();
    assert.equal(await request.headerValue("x-expected-account-id"),owner.identity.accountId);
    assert.equal(await request.headerValue("x-expected-subject-id"),owner.identity.id);
    assert.equal(await request.headerValue("x-provider-key"),null);
    assert.match(await request.headerValue("x-import-id"),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(await request.headerValue("content-type"),"application/pdf");
    assert.equal(new URL(request.url()).search,"");
    // Chromium can leave Response.body pending for a failed proxy request.
    // The route regression independently verifies the exact 502 JSON body.
    // The installed journey still requires the 502, visible failure and
    // byte-identical persisted document/chunk inventory.
    if(expected!==200)return response.status();
    return Promise.race([response.json(),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error("PDF response body timed out")),15000);timer.unref()})]);
  };
  const openPicker=async()=>{
    await page.getByRole("button",{name:"More actions",exact:true}).click();
    await page.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=page.getByRole("dialog",{name:"Upload a document"});
    await expect(dialog).toBeVisible(opt);return dialog;
  };
  const replace=async(title,buffer,decision)=>{
    const dialog=await openPicker();
    await dialog.locator('input[type="file"]').setInputFiles({name:title,mimeType:"application/pdf",buffer});
    const upload=dialog.getByRole("button",{name:"Upload & Parse"});
    await expect(upload).toBeEnabled(opt);await upload.click();
    const confirm=page.getByRole("alertdialog",{name:"Replace document?"});
    await expect(confirm).toBeVisible(opt);
    await confirm.getByRole("button",{name:decision,exact:true}).click();
    await expect(confirm).toHaveCount(0,opt);
  };
  try{
    await page.route(provider,modelHandler);
    await navigateStyled(page,url);
    const before=await inventory();assert.equal(before.documents.length,1);assert.equal(before.documents[0].id,docId);
    markAction("configured local OCR settings");
    await island.getByRole("button",{name:"Agent settings",exact:true}).click();
    const settings=page.getByRole("dialog",{name:"Agent settings"});
    await settings.getByRole("button",{name:"Documents",exact:true}).click();
    await expect(settings.getByRole("button",{name:"Documents",exact:true})).toHaveAttribute("aria-description","Available",opt);
    await expect(settings.getByText(/Server-configured Mistral OCR is available/)).toBeVisible(opt);
    await settings.locator('input[type="password"]').fill("synthetic-wave116-personal");
    await settings.getByRole("button",{name:"Save",exact:true}).click();
    await page.keyboard.press("Escape");await expect(settings).toHaveCount(0,opt);
    markAction("real image-only local toolbar import and retrieval");
    const raster=await futureLocalRasterProof({page,origin,boardId,save,mode:"controlled",readParsedResult,searchLocalDocument});
    assert.equal(requests.length,1);
    const durable=await inventory();assert.equal(durable.documents.length,2);
    assert.equal(raster.expected.text,"The amber lighthouse is ready.");assert.equal(raster.expected.page,2);
    markAction("same-title cancellation");
    await replace(raster.title,raster.pdf,"Cancel");
    assert.equal(requests.length,1);assert.deepEqual(await inventory(),durable);
    markAction("failed confirmed replacement");
    const failure=readParsedResult(502);
    await replace(raster.title,textCitationPdf(),"Replace document");
    assert.equal(await failure,502);
    console.log("WAVE116_LOCAL_PDF_REPLACEMENT_502");
    await expect(page.locator("[data-sonner-toast]").filter({hasText:/Failed to parse document/})).toBeVisible(opt);
    assert.equal(requests.length,2);assert.deepEqual(await inventory(),durable);
    console.log("WAVE116_LOCAL_PDF_REPLACEMENT_PRESERVED");
    markAction("actual composer attachment");
    const attachTitle="Wave116 attached raster.pdf";
    const button=island.getByRole("button",{name:"Attach a PDF",exact:true});
    await expect(button).toBeEnabled(opt);
    const chooser=await Promise.all([page.waitForEvent("filechooser",{timeout:15000}),button.click()]).then(values=>values[0]);
    console.log("WAVE116_LOCAL_PDF_ATTACHMENT_CHOOSER");
    const attachedParsed=readParsedResult();
    await chooser.setFiles({name:attachTitle,mimeType:"application/pdf",buffer:raster.pdf});
    assert.deepEqual(await attachedParsed,{pages:2,page_markdown:["PAGE ONE DECOY","The amber lighthouse is ready."],markdown:"PAGE ONE DECOY\n\n"+raster.expected.text});
    const node=page.locator("[data-document-id]").filter({has:page.getByText(attachTitle,{exact:true})});
    await expect(node).toHaveCount(1,opt);const attachId=await node.getAttribute("data-document-id");assert.ok(attachId&&attachId!==raster.docId);
    await navigateStyled(page,url);await expect(node).toHaveCount(1,opt);
    const final=await inventory();assert.equal(final.documents.length,3);
    const chunk=final.chunks.find(c=>c.docId===attachId&&c.page===2);assert.ok(chunk);
    const exact={docId:attachId,docTitle:attachTitle,chunkId:chunk.chunkId,text:chunk.text,page:2};
    const hit=await searchLocalDocument({query:"lighthouse",docId:attachId,title:attachTitle});
    assert.ok(hit.results.some(h=>h.docId===exact.docId&&h.docTitle===exact.docTitle&&h.chunkId===exact.chunkId&&h.text===exact.text&&h.page===exact.page));
    assert.deepEqual(final.documents.filter(d=>d.id!==attachId),durable.documents);
    assert.deepEqual(final.chunks.filter(c=>c.docId!==attachId),durable.chunks);
    assert.equal(requests.length,3);assert.ok(caps.length>0);assert.deepEqual(unexpected,[]);
    const importIds=await Promise.all(requests.map(r=>r.headerValue("x-import-id")));assert.equal(new Set(importIds).size,3);
    await save("wave116-local-pdf-result",{localOnly:true,controlledUpstream:true,liveProvider:false,actualSettings:true,actualToolbar:true,actualAttachment:true,
      parsedPages:2,toolbar:raster.expected,attachment:exact,cancelDispatchedZero:true,failedReplacementPreserved:true,originalMarkdownPreserved:true,
      reopened:true,postCount:requests.length,importIds,turns,unexpected});
    console.log("WAVE116_LOCAL_PDF_PASS");
  }finally{page.off("request",observed);await page.unroute(provider,modelHandler).catch(()=>{})}
}
