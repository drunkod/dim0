import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { join } from "node:path";
import { navigateStyled } from "./styled-navigation.mjs";

export async function nestedSheetProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence,referenceUndo=false}) {
  const page=owner.page,other=viewer.page,options={timeout:30000};
  const parent=randomUUID(),parentTitle="Parent page",body="Independent nested sheet body 20261202";
  let client,reader,stage="owner client setup";
  try {
    client=await connect(await authorize(owner,board,"board:read board:write","Nested sheet rehearsal"));
    const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
    const get=id=>call("get_canvas_entity",{entity_id:id});
    stage="create parent and child reference";
    await call("write_note",{id:parent,title:parentTitle,markdown:"Parent content",note_type:"sheet",x:30,y:30});
    const parentUrl=origin+"/boards/"+board+"/sheets/"+parent;
    const editor=p=>p.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
    await navigateStyled(page,parentUrl);
    await expect(page.getByRole("navigation",{name:"Breadcrumb"})).toContainText(parentTitle,options);
    const edit=editor(page);await expect(edit).toHaveAttribute("contenteditable","true",options);
    await edit.click();await edit.press("End");await edit.press("Enter");await edit.pressSequentially("/subpage");
    await page.getByRole("button",{name:"Sub-page",exact:true}).click();
    await expect.poll(()=>new URL(page.url()).pathname.split("/sheets/")[1],options).not.toBe(parent);
    const child=new URL(page.url()).pathname.split("/sheets/")[1];
    assert.ok(child&&child!==parent,"subpage navigation did not identify a child");
    const childRecord=await get(child);
    assert.equal(childRecord.payload.sheetParentId,parent);
    assert.equal(childRecord.payload.parentId,undefined);
    await expect.poll(async()=>String((await get(parent)).payload.content?.markdown),options).toContain(child);
    console.log("NESTED_SHEET_CREATED",JSON.stringify({parent,child,parentChipCommitted:true}));
    await expect(editor(page)).toHaveAttribute("contenteditable","true",options);
    await editor(page).fill(body);
    await expect.poll(async()=>(await get(child)).payload.content?.markdown,options).toContain(body);
    const saved=await get(child);
    await navigateStyled(page,parentUrl);
    await expect(editor(page).locator(".subpage-card")).toHaveCount(1,options);
    await editor(page).locator(".subpage-card").click();
    await expect(page).toHaveURL(origin+"/boards/"+board+"/sheets/"+child,options);
    await expect(editor(page)).toContainText(body,options);
    await page.reload({waitUntil:"load"});
    await expect(editor(page)).toContainText(body,options);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});
    assert.equal(invite.status,201);
    const joined=await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});
    assert.equal(joined.status,200);
    await navigateStyled(other,parentUrl);
    await expect(editor(other).locator(".subpage-card")).toBeVisible(options);
    await editor(other).locator(".subpage-card").click();
    await expect(editor(other)).toContainText(body,options);
    await expect(editor(other)).toHaveAttribute("contenteditable","false",options);
    reader=await connect(await authorize(viewer,board,"board:read","Nested sheet independent reader"));
    const independent=success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:child}}));
    assert.deepEqual(independent,saved);
    await navigateStyled(other,origin+"/boards/"+board+"/sheets/"+child);
    await other.screenshot({path:join(evidence,"nested-sheet-viewer.png"),animations:"disabled"});
    await save("nested-sheet-result",{parent,child,version:saved.version,chipCommitted:true,ownerEditReload:true,viewerReadOnly:true,independentMcp:true});
    console.log("NESTED_SHEET_PASS",JSON.stringify({parent,child,version:saved.version,independentMcp:true}));

    if(!referenceUndo)return;

    stage="capture parent before reference removal";
    await navigateStyled(page,parentUrl);
    const parentBefore=await get(parent);
    const childBefore=await get(child);
    assert.equal(childBefore.payload.id,child);
    const parentMarkdown=String(parentBefore.payload.content?.markdown??"");
    assert.ok(parentMarkdown.includes(child),"committed parent markdown did not contain child id before removal");
    await expect(editor(page).locator(".subpage-card")).toHaveCount(1,options);

    stage="remove parent reference with TipTap keyboard";
    const card=editor(page).locator(".subpage-card");
    const block=editor(page).locator(":scope > .node-subpage");
    const followingBlock=editor(page).locator(":scope > p").filter({hasText:"Parent content"});
    await expect(followingBlock).toHaveCount(1,options);
    const dom=await editor(page).evaluate(el=>Array.from(el.children,c=>({tag:c.tagName,className:c.className,text:c.textContent})));
    await save("nested-sheet-before-reference-removal",{parent,child,parentBefore,childBefore,dom});
    assert.equal(dom.length,2);
    assert.ok(dom[0].className.includes("node-subpage"));
    assert.equal(dom[1].text,"Parent content");
    // Select the real block atom with normal keyboard navigation from the
    // following paragraph; this is the DOM order observed in the editor.
    await followingBlock.click();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowLeft");
    await expect(block).toHaveClass(/ProseMirror-selectednode/,options);
    await page.keyboard.press("Backspace");
    await expect(card).toHaveCount(0,options);
    await expect.poll(async()=>String((await get(parent)).payload.content?.markdown??""),options).not.toContain(child);
    const parentAfterRemoval=await get(parent);
    assert.ok(String(parentAfterRemoval.payload.content?.markdown).includes("Parent content"),"deletion must preserve other parent text");
    assert.ok(parentAfterRemoval.version>parentBefore.version,"parent reference removal did not commit a new version");
    assert.deepEqual(await get(child),childBefore,"removing the parent reference changed the child entity");

    stage="undo parent reference removal";
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async()=>String((await get(parent)).payload.content?.markdown??""),options).toContain(child);
    await expect(editor(page).locator(".subpage-card")).toHaveCount(1,options);
    const parentAfterUndo=await get(parent);
    assert.ok(parentAfterUndo.version>parentAfterRemoval.version,"parent reference Undo did not commit a new version");
    const restoredMarkdown=String(parentAfterUndo.payload.content?.markdown??"");
    assert.equal(restoredMarkdown,parentMarkdown,"Undo must restore the exact parent Markdown");
    assert.equal((restoredMarkdown.match(new RegExp(child,"g"))??[]).length,1,"Undo did not restore exactly one child reference");
    await editor(page).locator(".subpage-card").click();
    await expect(page).toHaveURL(origin+"/boards/"+board+"/sheets/"+child,options);
    await expect(editor(page)).toContainText(body,options);
    assert.deepEqual(await get(child),childBefore,"parent reference Undo changed the child canonical record");

    stage="independent reader reload after reference Undo";
    await navigateStyled(other,parentUrl);
    await other.reload({waitUntil:"load"});
    await expect(editor(other).locator(".subpage-card")).toHaveCount(1,options);
    await editor(other).locator(".subpage-card").click();
    await expect(other).toHaveURL(origin+"/boards/"+board+"/sheets/"+child,options);
    await expect(editor(other)).toContainText(body,options);
    await expect(editor(other)).toHaveAttribute("contenteditable","false",options);
    assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:parent}})),parentAfterUndo);
    assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:child}})),childBefore);
    await save("nested-sheet-lifecycle-result",{
      parent,child,parentVersionBefore:parentBefore.version,parentVersionAfterRemoval:parentAfterRemoval.version,
      parentVersionAfterUndo:parentAfterUndo.version,childRecordUnchanged:true,parentReferenceRemoved:true,
      parentReferenceUndoRestored:true,ownerReopenedExactChild:true,independentReaderReload:true,
      childEntityDeletionActionFoundInEditor:false,childEntityDeletionGap:"no child entity deletion action found in editor",
      distinction:"The original PageProvider contract exposes list/get/create but no delete operation; deleting this parent reference leaves the child entity unchanged.",
    });
    console.log("NESTED_SHEET_REFERENCE_UNDO_PASS",JSON.stringify({parent,child,parentVersionBefore:parentBefore.version,parentVersionAfterUndo:parentAfterUndo.version,childRecordUnchanged:true,independentReaderReload:true,childEntityDeletionGap:"no child entity deletion action found in editor"}));
  } catch(error) {
    console.error("NESTED_SHEET_STAGE_FAILURE",JSON.stringify({stage,error:String(error)}));
    throw error;
  } finally {
    await Promise.allSettled([reader?.close(),client?.close()].filter(Boolean));
  }
}
