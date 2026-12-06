import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fixtureKey,pdfFixtures} from "../../../server/test/helpers/wave111-ocr-fixture.mjs";

export async function wave111PdfUploadProof({owner,board,origin,api,save}){
  const page=owner.page,opt={timeout:30000};
  const [initial,replacement,failure]=pdfFixtures;
  const requests=[];
  const observed=r=>{
    const u=new URL(r.url());
    if(u.origin===origin&&r.method()==="POST"&&["/patchboard-private/api/document-parser","/patchboard-private/api/canvas/write-document"].includes(u.pathname))
      requests.push(u.pathname);
  };
  const inventory=async()=>{const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);return r.body.entities.sort((a,b)=>a.id.localeCompare(b.id))};
  const search=async query=>{const r=await api(page,"canvas/doc-search",{board_id:board,query});assert.equal(r.status,200);return r.body};
  const open=async f=>{
    await page.getByRole("button",{name:"More actions",exact:true}).click();
    await page.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=page.getByRole("dialog",{name:"Upload a document"});
    await expect(dialog).toBeVisible(opt);
    await dialog.locator('input[type="file"]').setInputFiles({name:f.title,mimeType:"application/pdf",buffer:f.buffer});
    return dialog;
  };
  const upload=async(f,version)=>{
    const dialog=await open(f);
    await dialog.getByLabel("Mistral API key for this upload",{exact:true}).fill(fixtureKey);
    const parsedPromise=page.waitForResponse(r=>new URL(r.url()).pathname==="/patchboard-private/api/document-parser"&&r.request().method()==="POST",{timeout:90000});
    const writtenPromise=page.waitForResponse(r=>new URL(r.url()).pathname==="/patchboard-private/api/canvas/write-document"&&r.request().method()==="POST",{timeout:90000});
    void parsedPromise.catch(()=>{});void writtenPromise.catch(()=>{});
    await dialog.getByRole("button",{name:"Upload & Parse",exact:true}).click();
    if(version>0){
      const confirm=page.getByRole("alertdialog",{name:"Replace document?"});
      await expect(confirm).toBeVisible(opt);
      await confirm.getByRole("button",{name:"Replace document",exact:true}).click();
    }
    const parsed=await parsedPromise;assert.equal(parsed.status(),200);
    assert.deepEqual(await parsed.json(),{markdown:f.page_markdown.join("\n\n"),pages:2,page_markdown:f.page_markdown});
    const written=await writtenPromise;assert.equal(written.status(),version===0?201:200);
    const input=written.request().postDataJSON();assert.equal(input.expected_version,version);assert.deepEqual(input.page_markdown,f.page_markdown);
    const receipt=await written.json();
    assert.equal(receipt.version,version+1);assert.equal(receipt.documentVersion,version+1);assert.equal(receipt.pages,2);
    await expect(page.getByText(/^Parsing & Analyzing document…/)).toHaveCount(0,opt);
    return receipt;
  };
  await navigateStyled(page,origin+"/boards/"+board);
  page.on("request",observed);
  try{
    const before=await inventory();
    const caps=await api(page,"document-parser?board_id="+board);
    assert.equal(caps.status,200);assert.deepEqual(caps.body,{provider:"mistral",managed:false,byok:true});
    const gate=await open(initial);
    await expect(gate.getByLabel("Mistral API key for this upload",{exact:true})).toBeVisible(opt);
    await expect(gate.getByRole("button",{name:"Upload & Parse",exact:true})).toBeDisabled(opt);
    await gate.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.deepEqual(requests,[]);assert.deepEqual(await inventory(),before);
    const broken=await open(failure);
    await broken.getByLabel("Mistral API key for this upload",{exact:true}).fill(fixtureKey);
    const failed=page.waitForResponse(r=>new URL(r.url()).pathname==="/patchboard-private/api/document-parser"&&r.request().method()==="POST",{timeout:90000});
    void failed.catch(()=>{});
    await broken.getByRole("button",{name:"Upload & Parse",exact:true}).click();
    const failureResponse=await failed;assert.equal(failureResponse.status(),502);assert.deepEqual(await failureResponse.json(),{error:"OCR provider request failed"});
    await expect(page.getByText("OCR provider request failed",{exact:true})).toBeVisible(opt);
    assert.deepEqual(await inventory(),before);assert.deepEqual((await search(failure.query)).results,[]);
    assert.deepEqual(requests,["/patchboard-private/api/document-parser"]);
    const first=await upload(initial,0);
    const firstHit={docId:first.id,docTitle:initial.title,chunkId:first.id+"#1",text:initial.phrase,page:2,documentVersion:1,entityVersion:1};
    assert.deepEqual((await search(initial.query)).results,[firstHit]);
    const afterFirst=await inventory();assert.equal(afterFirst.length,before.length+1);
    const cancel=await open(replacement);
    await cancel.getByLabel("Mistral API key for this upload",{exact:true}).fill(fixtureKey);
    const count=requests.length;
    await cancel.getByRole("button",{name:"Upload & Parse",exact:true}).click();
    const confirm=page.getByRole("alertdialog",{name:"Replace document?"});await expect(confirm).toBeVisible(opt);
    await confirm.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(confirm).toHaveCount(0,opt);
    await expect(page.getByText(/^Parsing & Analyzing document…/)).toHaveCount(0,opt);
    assert.equal(requests.length,count);assert.deepEqual(await inventory(),afterFirst);assert.deepEqual((await search(initial.query)).results,[firstHit]);
    const second=await upload(replacement,1);
    assert.equal(second.id,first.id);assert.equal((await inventory()).length,afterFirst.length);
    assert.deepEqual((await search(initial.query)).results,[]);
    const hit={docId:second.id,docTitle:replacement.title,chunkId:second.id+"#1",text:replacement.phrase,page:2,documentVersion:2,entityVersion:2};
    const citation=await search(replacement.query);assert.deepEqual(citation.results,[hit]);
    assert.deepEqual(requests,["/patchboard-private/api/document-parser","/patchboard-private/api/document-parser","/patchboard-private/api/canvas/write-document","/patchboard-private/api/document-parser","/patchboard-private/api/canvas/write-document"]);
    const result={controlledUpstream:true,actualParserRoute:true,unconfiguredGateNoWrites:true,parserFailureNoWrites:true,cancelNoWrites:true,sameId:true,first,second,hit,citation,requests};
    await save("wave111-pdf-upload-result",result);
    console.log("WAVE111_PDF_UPLOAD_PASS");
    return result;
  }finally{page.off("request",observed)}
}
