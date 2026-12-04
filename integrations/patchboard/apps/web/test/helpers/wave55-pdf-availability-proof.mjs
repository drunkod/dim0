import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {textCitationPdf} from "./pdf-document-proof.mjs";

/** Exercise the actual editor assistant attachment, not the toolbar shortcut.
 * This disposable profile has no managed provider and no per-upload key. */
export async function wave55PdfAvailabilityProof({editor,board,origin,api,save}){
  const page=editor.page,opt={timeout:30000};
  const capability=await api(page,"document-parser?board_id="+board);
  assert.equal(capability.status,200);
  assert.equal(capability.body.managed,false);
  assert.equal(capability.body.byok,true);
  const snapshot=async()=>{const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);assert.equal(r.body.role,"member");return r.body.entities;};
  const before=await snapshot();
  let parserPosts=0,documentPosts=0;
  const observe=request=>{
    if(request.method()!=="POST")return;
    const pathname=new URL(request.url()).pathname;
    if(pathname==="/patchboard-private/api/document-parser")parserPosts++;
    if(pathname==="/patchboard-private/api/canvas/write-document")documentPosts++;
  };
  page.on("request",observe);
  try{
    await navigateStyled(page,origin+"/boards/"+board);
    const button=page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Attach a document",exact:true});
    await expect(button).toBeEnabled(opt);await button.click();
    const dialog=page.getByRole("dialog",{name:"Upload a document"});
    await expect(dialog).toBeVisible(opt);
    await dialog.locator('input[type="file"]').setInputFiles({name:"Wave55 unavailable parser.pdf",mimeType:"application/pdf",buffer:textCitationPdf()});
    await expect(dialog.getByLabel("Mistral API key for this upload",{exact:true})).toBeVisible(opt);
    await expect(dialog.getByRole("button",{name:"Upload & Parse",exact:true})).toBeDisabled(opt);
    await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
    await expect(dialog).toHaveCount(0,opt);
    assert.equal(parserPosts,0);assert.equal(documentPosts,0);
    assert.deepEqual(await snapshot(),before);
    await save("wave55-pdf-availability-result",{editor:true,managedParser:false,byokAvailable:true,attachmentEnabled:true,pdfSubmitDisabled:true,parserPosts,documentPosts,canvasUnchanged:true,actualOcr:false});
    console.log("WAVE55_PDF_AVAILABILITY_PASS");
  }finally{page.off("request",observe);}
}
