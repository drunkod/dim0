import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {rasterCitationPdf} from "./pdf-document-proof.mjs";
import {navigateStyled} from "./styled-navigation.mjs";

/** Prepared in Wave115 and invoked by Wave116. The authenticated
 * browser parser must be bound before calling this. The caller supplies the
 * actual controlled OCR backend, not a browser response mock. For live OCR
 * authorize the provider independently and compare its observed page text. */
export async function folderLocalRasterProof({page,origin,boardId,rootId,save,mode,readParsedResult,searchLocalDocument,resultName="wave126-local-raster-result",fixture={title:"Wave115 image-only raster.pdf",passage:"The amber lighthouse is ready.",decoy:"PAGE ONE DECOY",query:"lighthouse"}}){
  assert.ok(mode==="controlled"||mode==="authorized-live");
  assert.equal(typeof readParsedResult,"function");
  assert.ok(searchLocalDocument===undefined||typeof searchLocalDocument==="function");
  const {title,passage,decoy,query,marker}=fixture;
  const opt={timeout:60000},url=origin+"/local/"+boardId+"?root_id="+rootId;
  await navigateStyled(page,url);
  const bytes=await page.evaluate(texts=>texts.map(text=>{
    const canvas=document.createElement("canvas");canvas.width=900;canvas.height=600;
    const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,900,600);
    ctx.fillStyle="#000";ctx.font="44px sans-serif";ctx.fillText(text,45,140);
    return canvas.toDataURL("image/jpeg",.95).split(",")[1];
  }),[decoy,passage]);
  const rawPdf=rasterCitationPdf(bytes.map(b=>Buffer.from(b,"base64")));
  const pdf=marker?Buffer.concat([rawPdf,Buffer.from("\n"+marker+"\n")]):rawPdf;
  assert.ok(!pdf.includes(Buffer.from(passage)));
  assert.ok(!pdf.includes(Buffer.from(decoy)));
  const inventory=()=>page.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["documents","chunks"],"readonly");
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      return {documents:await get(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),chunks:await get(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId)))};
    }finally{db.close()}
  },boardId);
  const before=await inventory();assert.ok(!before.documents.some(d=>d.title===title));
  await page.getByRole("button",{name:"More actions",exact:true}).click();
  await page.getByRole("menuitem",{name:/^Document/}).click();
  const dialog=page.getByRole("dialog",{name:"Upload a document"});
  await dialog.locator('input[type="file"]').setInputFiles({name:title,mimeType:"application/pdf",buffer:pdf});
  const upload=dialog.getByRole("button",{name:"Upload & Parse"});
  await expect(upload).toBeEnabled(opt); // do not manufacture readiness
  const parsedPromise=readParsedResult(); // attach observer before click
  await upload.click();
  const parsed=await parsedPromise;
  assert.equal(parsed.pages,2);assert.equal(parsed.page_markdown.length,2);
  assert.ok(parsed.page_markdown[0].toLowerCase().includes(decoy.toLowerCase()));
  assert.ok(parsed.page_markdown[1].toLowerCase().includes(passage.toLowerCase()));
  if(mode==="controlled")assert.deepEqual(parsed.page_markdown,[decoy,passage]);
  assert.equal(parsed.markdown,parsed.page_markdown.join("\n\n"));
  const root=page.locator("[data-document-id]").filter({has:page.getByText(title,{exact:true})});
  await expect(root).toHaveCount(1,opt);
  const docId=await root.getAttribute("data-document-id");assert.ok(docId);
  await navigateStyled(page,url);await expect(root).toHaveCount(1,opt);
  const after=await inventory();
  assert.equal(after.documents.length,before.documents.length+1);
  assert.equal(after.documents.find(d=>d.id===docId)?.pages,2);
  const chunks=after.chunks.filter(c=>c.docId===docId);
  const match=chunks.find(c=>c.text.toLowerCase().includes(passage.toLowerCase()));
  assert.ok(match);assert.equal(match.page,2);
  assert.ok(parsed.page_markdown[1].includes(match.text));
  if(mode==="controlled")assert.deepEqual(chunks.sort((a,b)=>a.index-b.index).map(({index,text,page,chunkId})=>({index,text,page,chunkId})),[
    {index:0,text:decoy,page:1,chunkId:docId+"#0"},{index:1,text:passage,page:2,chunkId:docId+"#1"},
  ]);
  // Caller must exercise the actual local assistant doc_search turn after
  // reopening, not reconstruct a result from this expected object.
  const expected={docId,docTitle:title,chunkId:match.chunkId,text:match.text,page:2};
  if(searchLocalDocument){
    const actual=await searchLocalDocument({query,docId,title});
    assert.ok(actual.results.some(hit=>hit.docId===expected.docId&&hit.docTitle===expected.docTitle&&hit.chunkId===expected.chunkId&&hit.text===expected.text&&hit.page===expected.page));
  }
  await save(resultName,{mode,docId,parsedPages:2,exactCitation:expected,rasterBytes:pdf.length,reopened:true,actualLocalSearch:!!searchLocalDocument,liveProvider:mode==="authorized-live"});
  return {pdf,title,docId,expected};
}
