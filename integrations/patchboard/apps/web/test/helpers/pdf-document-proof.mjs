import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const stream=(data,dict="")=>{
  const bytes=Buffer.isBuffer(data)?data:Buffer.from(data);
  return Buffer.concat([Buffer.from("<< /Length "+bytes.length+" "+dict+" >>\nstream\n"),bytes,Buffer.from("\nendstream")]);
};
function pdf(objects){
  const parts=[Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n","latin1")],offsets=[0];
  let length=parts[0].length;
  for(const [index,object] of objects.entries()){
    offsets.push(length);
    const part=Buffer.concat([Buffer.from((index+1)+" 0 obj\n"),Buffer.isBuffer(object)?object:Buffer.from(object),Buffer.from("\nendobj\n")]);
    parts.push(part);length+=part.length;
  }
  parts.push(Buffer.from("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+
    offsets.slice(1).map(offset=>String(offset).padStart(10,"0")+" 00000 n \n").join("")+
    "trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+length+"\n%%EOF\n"));
  return Buffer.concat(parts);
}
const catalog="<< /Type /Catalog /Pages 2 0 R >>";
const pages="<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>";
const pageObject=(resource,contents)=>"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources "+resource+" /Contents "+contents+" 0 R >>";
const textPassage="The cobalt telescope is ready.";
const scanPassage="The amber lighthouse is ready.";
const decoy="PAGE ONE DECOY";
export function textCitationPdf(){
  const resource="<< /Font << /F1 5 0 R >> >>";
  return pdf([catalog,pages,pageObject(resource,6),pageObject(resource,7),"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    stream("BT /F1 24 Tf 72 650 Td ("+decoy+") Tj ET"),stream("BT /F1 24 Tf 72 650 Td ("+textPassage+") Tj ET")]);
}
export function rasterCitationPdf(jpegs){
  assert.equal(jpegs.length,2);
  const imageResource=id=>"<< /XObject << /Im0 "+id+" 0 R >> >>";
  const imageObject=bytes=>stream(bytes,"/Type /XObject /Subtype /Image /Width 900 /Height 600 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode");
  const paint=()=>stream("q 540 0 0 360 36 220 cm /Im0 Do Q");
  return pdf([catalog,pages,pageObject(imageResource(7),5),pageObject(imageResource(8),6),paint(),paint(),...jpegs.map(imageObject)]);
}
async function scanFixture(page){
  const images=await page.evaluate(texts=>texts.map(text=>{
    const canvas=document.createElement("canvas");canvas.width=900;canvas.height=600;
    const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,900,600);
    ctx.font="44px sans-serif";ctx.fillStyle="#000";ctx.fillText(text,45,140);
    return canvas.toDataURL("image/jpeg",.95).split(",")[1];
  }),[decoy,scanPassage]);
  return rasterCitationPdf(images.map(value=>Buffer.from(value,"base64")));
}
const normalize=text=>text.toLowerCase().replace(/\s+/g," ").trim();
const describe=f=>({title:f.title,bytes:f.buffer.length,sha256:createHash("sha256").update(f.buffer).digest("hex"),page:2,kind:f.kind});
// QA only: macOS PDFKit reads embedded text from the exact PDF upload bytes.
// This is NOT a production parser, scanned OCR, or configured Mistral acceptance.
function embeddedPdfPages(bytes){
  const dir=mkdtempSync(join(tmpdir(),"sashai-pdfkit-fixture-")),file=join(dir,"source.pdf");
  try{
    writeFileSync(file,bytes,{mode:0o600});
    const script='ObjC.import("PDFKit"); function run(argv){const doc=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));if (!doc || doc.isNil()) throw Error("No PDF"); const pages=[];for(let i=0;i<Number(doc.pageCount);i++)pages.push(ObjC.unwrap(doc.pageAtIndex(i).string)||""); return JSON.stringify(pages);}';
    return JSON.parse(execFileSync("/usr/bin/osascript",["-l","JavaScript","-e",script,file],{encoding:"utf8",timeout:30000,maxBuffer:1024*1024}));
  }finally{rmSync(dir,{recursive:true,force:true});}
}
/** Real PDF bytes and canonical Jazz search; real configured OCR when available.
 * Otherwise macOS QA intercepts only the native parser POST for embedded text.
 * The model transport is always controlled; never claim scanned OCR on fixture mode.
 */
export async function pdfDocumentProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence,diagnostics}){
  const page=owner.page,other=viewer.page,url=origin+"/boards/"+board,opt={timeout:30000};
  const provider="https://api.openai.com/v1/chat/completions";
  let reader,stage="setup",handler,parserHandler,parserMatch,parserError,parserRequests=0,modelCalls=0,modelError;
  let controlledText=false,providerGate=false;
  const documents=[];
  const fixtures=[{title:"Text citation fixture.pdf",kind:"text",query:"cobalt",phrase:textPassage,buffer:textCitationPdf()},
    {title:"Scanned citation fixture.pdf",kind:"raster",query:"amber",phrase:scanPassage,buffer:await scanFixture(page)}];
  const info=fixtures.map(describe);
  let activeFixtures=fixtures;
  for(const f of fixtures)assert.ok(f.buffer.length>100&&f.buffer.length<5*1024*1024);
  const list=()=>reader.callTool({name:"list_canvas_entities",arguments:{board_id:board,limit:500}}).then(success).then(r=>r.entities);
  const search=query=>reader.callTool({name:"doc_search",arguments:{board_id:board,query}}).then(success);
  const open=async fixture=>{
    await page.getByRole("button",{name:"More actions",exact:true}).click();
    await page.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=page.getByRole("dialog",{name:"Upload a document"});
    await expect(dialog).toBeVisible(opt);
    await dialog.locator('input[type="file"]').setInputFiles({name:fixture.title,mimeType:"application/pdf",buffer:fixture.buffer});
    return dialog;
  };
  try{
    assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    assert.equal((await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","PDF citation independent reader"));
    assert.ok(!(await reader.listTools()).tools.some(tool=>tool.name==="write_document"));
    await navigateStyled(page,url);
    const before=await list();
    const capabilities=await api(page,"document-parser?board_id="+board);
    assert.equal(capabilities.status,200);assert.equal(capabilities.body.provider,"mistral");
    assert.equal(capabilities.body.byok,true);assert.equal(typeof capabilities.body.managed,"boolean");
    const managed=capabilities.body.managed,key=process.env.DIM0_QA_MISTRAL_OCR_KEY?.trim();
    if(!managed&&!key){
      stage="unconfigured parser gate";
      const dialog=await open(fixtures[0]);
      await expect(dialog.getByLabel("Mistral API key for this upload",{exact:true})).toBeVisible(opt);
      await expect(dialog.getByRole("button",{name:"Upload & Parse",exact:true})).toBeDisabled(opt);
      await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
      assert.deepEqual(await list(),before);
      for(const fixture of fixtures)assert.deepEqual((await search(fixture.query)).results,[]);
      providerGate=true;
      await save("pdf-document-provider-gate",{status:"blocked-no-configured-parser",actualOcr:false,providerGate:true,fixtures:info,noWrites:true});
      console.log("PDF_DOCUMENT_PROVIDER_BLOCKED");
      if(process.platform!=="darwin"){
        await save("pdf-document-result",{status:"blocked-no-configured-parser",actualOcr:false,providerGate:true,fixtures:info,noWrites:true});
        return;
      }
      controlledText=true;activeFixtures=[fixtures[0]];
      parserMatch=u=>u.origin===origin&&u.pathname==="/patchboard-private/api/document-parser"&&u.searchParams.get("board_id")===board;
      parserHandler=async route=>{
        if(route.request().method()!=="POST")return route.fallback();
        try{
          const bytes=route.request().postDataBuffer();
          assert.ok(bytes);assert.deepEqual(bytes,fixtures[0].buffer);
          assert.equal(route.request().headers()["x-provider-key"],"synthetic-pdfkit-transport");
          assert.equal(route.request().headers()["content-type"],"application/pdf");
          parserRequests++;assert.equal(parserRequests,1);
          const page_markdown=embeddedPdfPages(bytes);
          assert.deepEqual(page_markdown,[decoy,textPassage]);
          await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({pages:page_markdown.length,page_markdown,markdown:page_markdown.join("\n\n")})});
        }catch(error){parserError=error;await route.abort().catch(()=>{});}
      };
      await page.route(parserMatch,parserHandler);
    }
    for(const fixture of activeFixtures){
      stage="upload "+fixture.kind+" PDF";
      const dialog=await open(fixture);
      if(!managed)await dialog.getByLabel("Mistral API key for this upload",{exact:true}).fill(controlledText?"synthetic-pdfkit-transport":key);
      const parsedPromise=page.waitForResponse(r=>new URL(r.url()).pathname==="/patchboard-private/api/document-parser"&&r.request().method()==="POST",{timeout:90000});
      const writtenPromise=page.waitForResponse(r=>new URL(r.url()).pathname==="/patchboard-private/api/canvas/write-document"&&r.request().method()==="POST",{timeout:90000});
      void parsedPromise.catch(()=>{});void writtenPromise.catch(()=>{});
      await dialog.getByRole("button",{name:"Upload & Parse",exact:true}).click();
      const parsedResponse=await parsedPromise;if(parserError)throw parserError;assert.equal(parsedResponse.status(),200,"PDF parser transport failed");
      const parsed=await parsedResponse.json();assert.equal(parsed.pages,2);
      assert.equal(parsed.page_markdown.length,2);assert.equal(parsed.markdown,parsed.page_markdown.join("\n\n"));
      assert.ok(normalize(parsed.page_markdown[1]).includes(normalize(fixture.phrase)));
      assert.ok(!normalize(parsed.page_markdown[0]).includes(fixture.query));
      const written=await writtenPromise;assert.equal(written.status(),201);
      const doc=await written.json();assert.equal(doc.pages,2);assert.equal(doc.version,1);assert.equal(doc.documentVersion,1);
      const citation=await search(fixture.query);
      const hits=citation.results.filter(hit=>hit.docId===doc.id&&normalize(hit.text).includes(normalize(fixture.phrase)));
      assert.equal(hits.length,1);const hit=hits[0];assert.equal(hit.docTitle,fixture.title);
      assert.ok(hit.chunkId.startsWith(doc.id+"#"));assert.equal(hit.page,2);
      assert.equal(hit.documentVersion,1);assert.equal(hit.entityVersion,1);
      const entity=await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:doc.id}}).then(success);
      assert.equal(entity.payload.type,"document");assert.equal(entity.version,1);
      documents.push({...describe(fixture),docId:doc.id,chunkId:hit.chunkId,documentVersion:hit.documentVersion,entityVersion:hit.entityVersion,citation,entity});
    }
    assert.equal((await list()).length,before.length+activeFixtures.length);
    if(controlledText){assert.equal(parserRequests,1);assert.deepEqual((await search(fixtures[1].query)).results,[]);await page.unroute(parserMatch,parserHandler);parserHandler=undefined;}
    stage="reload and native assistant citation parity";
    await navigateStyled(page,url);await navigateStyled(other,url);
    for(const [i,doc] of documents.entries()){
      assert.deepEqual(await search(fixtures[i].query),doc.citation);
      const fromViewer=await api(other,"canvas/entity?board_id="+board+"&entity_id="+doc.docId);
      assert.equal(fromViewer.status,200);assert.deepEqual(fromViewer.body,doc.entity);
      const fromOwner=await api(page,"canvas/entity?board_id="+board+"&entity_id="+doc.docId);
      assert.equal(fromOwner.status,200);assert.deepEqual(fromOwner.body,doc.entity);
    }
    const expand=page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true});
    if(await expand.isVisible())await expand.click();
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();
    const answer=documents.map((doc,i)=>activeFixtures[i].phrase+" "+doc.title+" (page 2, "+doc.chunkId+").").join("\n");
    handler=async route=>{
      try{
        const body=route.request().postDataJSON();
        assert.ok(body.tools.some(tool=>tool.function.name==="doc_search"));
        if(modelCalls>0)assert.deepEqual(JSON.parse(body.messages.at(-1).content),documents[modelCalls-1].citation);
        assert.ok(modelCalls<=activeFixtures.length);
        const delta=modelCalls===activeFixtures.length?{content:answer}:{tool_calls:[{index:0,id:"pdf-read-"+modelCalls,type:"function",function:{name:"doc_search",arguments:JSON.stringify({query:activeFixtures[modelCalls].query})}}]};
        modelCalls++;
        await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
      }catch(error){modelError=error;await route.abort().catch(()=>{});}
    };
    await page.route(provider,handler);
    await page.getByLabel("Ask this board").fill(controlledText?"Find the cobalt telescope passage; cite its page number.":"Find the cobalt telescope and amber lighthouse passages; cite page numbers.");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect.poll(()=>modelCalls===activeFixtures.length+1||!!modelError,opt).toBe(true);
    if(modelError)throw modelError;
    for(const doc of documents){
      await expect(page.getByRole("log")).toContainText(doc.title,opt);
      await expect(page.getByRole("log")).toContainText("page 2, "+doc.chunkId,opt);
    }
    await page.screenshot({path:join(evidence,"pdf-citation-result.png"),animations:"disabled"});
    await save("pdf-document-result",{status:controlledText?"text-citation-passed-configured-ocr-blocked":"passed",actualOcr:!controlledText,configuredParser:!controlledText,providerGate,parserRequests:controlledText?parserRequests:activeFixtures.length,extractor:controlledText?"macOS PDFKit (controlled QA transport)":"configured Mistral OCR",modelFixture:true,documents:documents.map(({citation,entity,...doc},i)=>({...doc,passage:activeFixtures[i].phrase,page:citation.results.find(hit=>hit.chunkId===doc.chunkId).page})),independentMcp:true,sameNativeToolResults:true,reload:true});
    console.log(controlledText?"PDF_TEXT_CITATION_QA_PASS":"PDF_DOCUMENT_CITATION_PASS");
  }catch(error){
    // No headers, secrets, or provider error response bodies in saved evidence.
    await save("pdf-document-failure",{stage,errorType:error?.name??"Error",fixtures:info,completed:documents.map(({citation,entity,...doc})=>doc)}).catch(()=>{});
    throw error;
  }finally{
    if(parserHandler)await page.unroute(parserMatch,parserHandler).catch(()=>{});
    if(handler)await page.unroute(provider,handler).catch(()=>{});
    await reader?.close().catch(()=>{});
  }
}
