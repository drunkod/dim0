import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";

/** Proves visible Sheet deletion and records the guarded off-scene child boundary. */
export async function sheetEntityDeletionProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence,nestedGap=true}){
  const page=owner.page,other=viewer.page,options={timeout:30000};
  let client,reader,stage="owner client setup";
  const target=randomUUID(),referenceOwner=randomUUID(),nestedParent=randomUUID();
  const targetTitle="Visible reference target",ownerTitle="Reference owner",nestedTitle="Nested deletion parent";
  let nestedChild;
  try{
    client=await connect(await authorize(owner,board,"board:read board:write","Sheet deletion boundary fixture"));
    const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
    const get=id=>call("get_canvas_entity",{entity_id:id});
    stage="create visible target and exact parent reference";
    await call("write_note",{id:target,title:targetTitle,markdown:"Target body",note_type:"sheet",x:40,y:80});
    const directive=`:::page ${target}\n${targetTitle}\n:::\n\nParent text`;
    await call("write_note",{id:referenceOwner,title:ownerTitle,markdown:directive,note_type:"sheet",x:700,y:80});
    const targetBefore=await get(target),ownerBefore=await get(referenceOwner);
    const parentUrl=origin+"/boards/"+board+"/sheets/"+referenceOwner;
    const editor=p=>p.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
    await navigateStyled(page,parentUrl);
    const chip=editor(page).locator(".subpage-card");
    await expect(chip).toHaveCount(1,options);await chip.click();
    await expect(page).toHaveURL(origin+"/boards/"+board+"/sheets/"+target,options);
    await expect(editor(page)).toContainText("Target body",options);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    const joined=await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});assert.equal(joined.status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Independent deletion boundary reader"));
    assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:target}})),targetBefore);
    assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:referenceOwner}})),ownerBefore);

    stage="delete visible target through its own canvas traffic light";
    await navigateStyled(page,origin+"/boards/"+board);
    const host=page.locator("[data-canvas-host]");
    const caption=host.getByTitle(targetTitle,{exact:true});await expect(caption).toBeVisible(options);
    const wrapper=caption.locator("xpath=ancestor::*[.//button[@aria-label='Delete']][1]");
    const deletion=wrapper.getByRole("button",{name:"Delete",exact:true});
    await expect(deletion).toHaveCount(1,options);
    const request=page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/patchboard-private/api/canvas/delete");
    await deletion.click();
    const response=await request;assert.equal(response.request().postDataJSON().entity_id,target);const responseBody=await response.json().catch(()=>null);
    const visibleDelete={status:response.status(),body:responseBody};
    assert.equal(response.status(),200,JSON.stringify(visibleDelete));
    await expect.poll(()=>get(target),options).toBeNull();
    assert.deepEqual(await get(referenceOwner),ownerBefore,"visible target deletion rewrote its referencing parent");
    assert.equal(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:target}})),null);
    assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:referenceOwner}})),ownerBefore);
    await page.screenshot({path:join(evidence,"sheet-visible-delete.png"),animations:"disabled"});
    await navigateStyled(page,parentUrl);await page.reload({waitUntil:"load"});
    const deletedChip=editor(page).locator(".subpage-card");await expect(deletedChip).toHaveCount(1,options);
    await expect(deletedChip).toContainText("(deleted)",options);await expect(deletedChip).toBeDisabled(options);
    assert.deepEqual(await get(referenceOwner),ownerBefore);
    await navigateStyled(other,parentUrl);await other.reload({waitUntil:"load"});
    await expect(editor(other).locator(".subpage-card")).toHaveCount(1,options);
    await expect(editor(other).locator(".subpage-card")).toContainText("(deleted)",options);await expect(editor(other).locator(".subpage-card")).toBeDisabled(options);
    assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:referenceOwner}})),ownerBefore);
    await page.screenshot({path:join(evidence,"sheet-visible-delete-parent-fallback.png"),animations:"disabled"});
    await save("sheet-visible-entity-delete-result",{target,referenceOwner,targetTitle,ownerTitle,http:visibleDelete,targetMissingForIndependentReader:true,parentUnchanged:true,ownerReloadDeletedFallback:true,viewerReloadDeletedFallback:true});
    console.log("SHEET_VISIBLE_ENTITY_DELETE_PASS",JSON.stringify({target,referenceOwner,http:visibleDelete,parentUnchanged:true}));

    // The verified visible-delete behavior is a permanent acceptance gate.
    // The known nested-parent gap is opt-in until an atomic cascade is implemented.
    if(!nestedGap)return;
    stage="create nested off-scene child fixture";
    await call("write_note",{id:nestedParent,title:nestedTitle,markdown:"Nested parent text",note_type:"sheet",x:60,y:700});
    await navigateStyled(page,origin+"/boards/"+board+"/sheets/"+nestedParent);
    await expect(editor(page)).toHaveAttribute("contenteditable","true",options);
    await editor(page).click();await editor(page).press("End");await editor(page).press("Enter");await editor(page).pressSequentially("/subpage");
    await page.getByRole("button",{name:"Sub-page",exact:true}).click();
    await expect.poll(()=>new URL(page.url()).pathname.split("/sheets/")[1],options).not.toBe(nestedParent);
    nestedChild=new URL(page.url()).pathname.split("/sheets/")[1];assert.ok(nestedChild&&nestedChild!==nestedParent);
    const childBody="Off-scene nested child body";
    await editor(page).fill(childBody);await expect.poll(async()=>(await get(nestedChild)).payload.content?.markdown,options).toContain(childBody);
    const parentNestedBefore=await get(nestedParent),childBefore=await get(nestedChild);
    assert.equal(childBefore.payload.sheetParentId,nestedParent);
    assert.equal(childBefore.payload.parentId,undefined);
    await navigateStyled(page,origin+"/boards/"+board+"/sheets/"+nestedParent);
    const nestedChip=editor(page).locator(".subpage-card");await expect(nestedChip).toHaveCount(1,options);
    assert.ok(parentNestedBefore.payload.content.markdown.includes(nestedChild));
    await expect(nestedChip).toContainText(childBefore.payload.label.markdown,options);
    await nestedChip.click();await expect(page).toHaveURL(origin+"/boards/"+board+"/sheets/"+nestedChild,options);
    await expect(editor(page)).toContainText(childBody,options);
    const panel=editor(page).locator("xpath=ancestor::div[.//button[@aria-label='Download markdown']][1]");
    await expect(panel.getByRole("button",{name:"Close",exact:true})).toBeVisible(options);
    await expect(panel.getByRole("button",{name:"Delete",exact:true})).toHaveCount(0,options);
    await navigateStyled(page,origin+"/boards/"+board);
    const nestedCaption=host.getByTitle(nestedTitle,{exact:true});await expect(nestedCaption).toBeVisible(options);
    await expect(host.getByText(childBody,{exact:true})).toHaveCount(0,options);
    await page.getByRole("button",{name:"Change view",exact:true}).click();
    await page.getByRole("menuitem",{name:"List",exact:true}).click();
    await expect(page.getByRole("button",{name:"Delete "+nestedTitle,exact:true})).toBeVisible(options);
    await expect(page.getByRole("button",{name:"Delete "+childBefore.payload.label.markdown,exact:true})).toHaveCount(0,options);
    await page.getByRole("button",{name:"Change view",exact:true}).click();
    await page.getByRole("menuitem",{name:"Board",exact:true}).click();
    await expect(nestedCaption).toBeVisible(options);
    await page.screenshot({path:join(evidence,"sheet-nested-offscene-before-delete.png"),animations:"disabled"});
    stage="attempt nested parent deletion through visible traffic light";
    const parentDelete=nestedCaption.locator("xpath=ancestor::*[.//button[@aria-label='Delete']][1]").getByRole("button",{name:"Delete",exact:true});
    const nestedRequest=page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/patchboard-private/api/canvas/delete");
    await parentDelete.click();const nestedResponse=await nestedRequest;assert.equal(nestedResponse.request().postDataJSON().entity_id,nestedParent);const nestedBody=await nestedResponse.json().catch(()=>null);
    const guardedDelete={status:nestedResponse.status(),body:nestedBody};
    const canonicalParent=await get(nestedParent),canonicalChild=await get(nestedChild);
    await page.screenshot({path:join(evidence,"sheet-nested-delete-response.png"),animations:"disabled"});
    if(nestedResponse.status()===409&&nestedBody?.error==="FOLDER_NOT_EMPTY"){
      assert.deepEqual(canonicalParent,parentNestedBefore);assert.deepEqual(canonicalChild,childBefore);
      await page.reload({waitUntil:"load"});
      await navigateStyled(page,origin+"/boards/"+board+"/sheets/"+nestedParent);
      const reopened=editor(page).locator(".subpage-card");await expect(reopened).toHaveCount(1,options);await expect(reopened).toContainText(childBefore.payload.label.markdown,options);
      assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:nestedParent}})),parentNestedBefore);
      assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:nestedChild}})),childBefore);
      assert.deepEqual(await get(nestedParent),parentNestedBefore);assert.deepEqual(await get(nestedChild),childBefore);
      await reopened.click();await expect(page).toHaveURL(origin+"/boards/"+board+"/sheets/"+nestedChild,options);await expect(editor(page)).toContainText(childBody,options);
      await page.screenshot({path:join(evidence,"sheet-nested-child-preserved.png"),animations:"disabled"});
      await save("sheet-nested-delete-gap-result",{nestedParent,nestedChild,http:guardedDelete,stage,recordsUnchanged:true,ownerReloadChipAndBodyPreserved:true,childRenderedAsCanvasCard:false,childListedInVisibleScene:false});
      console.log("SHEET_NESTED_DELETE_GAP_REPRODUCED",JSON.stringify({nestedParent,nestedChild,http:guardedDelete,parentUnchanged:true,childUnchanged:true}));
    }else{
      await save("sheet-nested-delete-unexpected-result",{nestedParent,nestedChild,http:guardedDelete,stage,parent:canonicalParent,child:canonicalChild});
      assert.fail("Nested delete result did not match guarded FOLDER_NOT_EMPTY refusal: "+JSON.stringify(guardedDelete));
    }
  }catch(error){
    await page.screenshot({path:join(evidence,"sheet-entity-deletion-failure.png"),animations:"disabled"}).catch(()=>{});
    await save("sheet-entity-deletion-failure",{stage,error:String(error),target,referenceOwner,nestedParent,nestedChild});
    console.error("SHEET_ENTITY_DELETION_STAGE_FAILURE",JSON.stringify({stage,error:String(error)}));throw error;
  }finally{await Promise.allSettled([reader?.close(),client?.close()].filter(Boolean));}
}
