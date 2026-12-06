import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {rasterCitationPdf} from "./pdf-document-proof.mjs";

export async function wave111OcrReadinessProof({owner,board,origin,api,save}){
  const page=owner.page,opt={timeout:30000},phrase="The amber lighthouse is ready.";
  const configured=!!(process.env.SASH_AI_MISTRAL_OCR_KEY?.trim()||process.env.DIM0_QA_MISTRAL_OCR_KEY?.trim());
  const requests=[];
  const observed=r=>{
    const u=new URL(r.url());
    if(u.origin===origin&&r.method()==="POST"&&["/patchboard-private/api/document-parser","/patchboard-private/api/canvas/write-document"].includes(u.pathname))requests.push(u.pathname);
  };
  await navigateStyled(page,origin+"/boards/"+board);
  const images=await page.evaluate(texts=>texts.map(text=>{
    const canvas=document.createElement("canvas");canvas.width=900;canvas.height=600;
    const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,900,600);
    ctx.font="44px sans-serif";ctx.fillStyle="#000";ctx.fillText(text,45,140);
    return canvas.toDataURL("image/jpeg",.95).split(",")[1];
  }),["PAGE ONE DECOY",phrase]);
  const buffer=rasterCitationPdf(images.map(value=>Buffer.from(value,"base64")));
  assert.ok(buffer.length>100&&!buffer.includes(Buffer.from(phrase)));
  const inventory=async()=>{const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);return r.body.entities.sort((a,b)=>a.id.localeCompare(b.id))};
  const before=await inventory();
  const caps=await api(page,"document-parser?board_id="+board);
  assert.equal(caps.status,200);assert.deepEqual(caps.body,{provider:"mistral",managed:false,byok:true});
  page.on("request",observed);
  try{
    await page.getByRole("button",{name:"More actions",exact:true}).click();
    await page.getByRole("menuitem",{name:/^Document/}).click();
    const dialog=page.getByRole("dialog",{name:"Upload a document"});
    await dialog.locator('input[type="file"]').setInputFiles({name:"Wave111 scanned citation.pdf",mimeType:"application/pdf",buffer});
    await expect(dialog.getByLabel("Mistral API key for this upload",{exact:true})).toBeVisible(opt);
    await expect(dialog.getByRole("button",{name:"Upload & Parse",exact:true})).toBeDisabled(opt);
    await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.deepEqual(requests,[]);assert.deepEqual(await inventory(),before);
    const search=await api(page,"canvas/doc-search",{board_id:board,query:"amber"});assert.equal(search.status,200);assert.deepEqual(search.body.results,[]);
    await save("wave111-ocr-readiness-result",{
      status:configured?"separate-live-rehearsal-required":"blocked-no-configured-parser",
      providerConfiguredInParent:configured,actualOcr:false,liveAttempted:false,
      rasterOnly:true,pages:2,sha256:createHash("sha256").update(buffer).digest("hex"),unconfiguredPickerNoWrites:true,
      liveProof:"Existing --narrow-chrome --pdf-document --helium journey without the controlled preload"
    });
    console.log("WAVE111_RASTER_GATE_PASS",configured?"LIVE_REHEARSAL_REQUIRED":"LIVE_OCR_BLOCKED");
  }finally{page.off("request",observed)}
}
