import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { platform } from "node:os";
import { expect } from "@playwright/test";
import { join } from "node:path";
import { navigateStyled } from "./styled-navigation.mjs";

/** Proves nested-sheet persistence, read-only sharing, and the opt-in reference undo lifecycle. */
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
    const observeCreation=async label=>{
      const state=await edit.evaluate(el=>{
        const tiptap=el.editor??el.__tiptapEditor??null;
        return {dom:Array.from(el.children,c=>({tag:c.tagName,className:typeof c.className==="string"?c.className:"",text:c.textContent})),selection:tiptap?.state.selection.toJSON()??null,document:tiptap?.getJSON()??null};
      });
      await save("nested-sheet-creation-"+label,state);
      console.log("NESTED_SHEET_CREATION_STATE",JSON.stringify({label,...state}));
    };
    await edit.click();await observeCreation("after-click");
    await edit.press("End");await observeCreation("after-end");
    await edit.press("Enter");await observeCreation("after-enter");
    await edit.pressSequentially("/subpage");await observeCreation("after-slash");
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

    stage="establish canonical leading-reference fixture";
    // Slash creation above intentionally remains a native user action. Its
    // insertion position varies with the browser caret. The separate Undo
    // scenario requires a leading atom and must not infer that position.
    const naturalParent=await get(parent),naturalChild=await get(child);
    const naturalMarkdown=String(naturalParent.payload.content?.markdown??"");
    const directive=`:::page ${child}\nUntitled\n:::`;
    const fixtureMarkdown=directive+"\n\nParent content";
    assert.ok([fixtureMarkdown,"Parent content\n\n"+directive].includes(naturalMarkdown.trim()),"slash creation must preserve exactly the reference and parent paragraph");
    let fixtureVersion=naturalParent.version;
    if(naturalMarkdown!==fixtureMarkdown){
      const seeded=await call("patch_canvas_entity",{entity_id:parent,expected_version:naturalParent.version,request_id:randomUUID(),field_patch:{content_markdown:fixtureMarkdown}});
      fixtureVersion=naturalParent.version+1;
      assert.equal(seeded.version,fixtureVersion);
      assert.deepEqual(seeded.payload,{...naturalParent.payload,version:fixtureVersion,content:{markdown:fixtureMarkdown}});
    }
    const seededParent=await get(parent);
    assert.equal(seededParent.version,fixtureVersion);
    assert.equal(seededParent.payload.content?.markdown,fixtureMarkdown);
    assert.deepEqual(await get(child),naturalChild,"fixture preparation must not change the child");
    assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:parent}})),seededParent);
    const setup={parent,child,naturalMarkdown,fixtureMarkdown,naturalVersion:naturalParent.version,fixtureVersion,childUnchanged:true};
    await save("diagnostics/nested-sheet-leading-fixture",setup);
    console.log("NESTED_SHEET_LEADING_FIXTURE",JSON.stringify(setup));

    stage="capture parent before reference removal";
    await navigateStyled(page,parentUrl);
    const parentBefore=await get(parent);
    const childBefore=await get(child);
    assert.equal(childBefore.payload.id,child);
    const parentMarkdown=String(parentBefore.payload.content?.markdown??"");
    assert.ok(parentMarkdown.includes(child),"committed parent markdown did not contain child id before removal");
    assert.deepEqual(parentBefore,seededParent,"opening the seeded parent must preserve canonical content and version");
    assert.deepEqual(childBefore,naturalChild,"opening the seeded parent must preserve the child");
    assert.equal(parentMarkdown,fixtureMarkdown);
    assert.equal((parentMarkdown.match(new RegExp(child,"g"))??[]).length,1);
    await expect(editor(page).locator(".subpage-card")).toHaveCount(1,options);

    stage="capture parent reference editor state";
    const card=editor(page).locator(".subpage-card");
    const block=editor(page).locator(":scope > .node-subpage");
    const followingBlock=editor(page).locator(":scope > p").filter({hasText:"Parent content"});
    await expect(followingBlock).toHaveCount(1,options);
    const snapshot=async(label)=>editor(page).evaluate((el,label)=>{
      const root=el;
      const selection=window.getSelection();
      // TipTap exposes no public instance on the root; inspect only known
      // read-only instance properties when the integration attaches one.
      const tiptap=root.editor??root.__tiptapEditor??null;
      const state=tiptap?.state;
      return {label,dom:Array.from(el.children,c=>({tag:c.tagName,className:typeof c.className==="string"?c.className:"",text:c.textContent})),
        focused:document.activeElement===root||root.contains(document.activeElement),
        activeElement:document.activeElement?.tagName??null,
        selection:selection?{anchorNode:selection.anchorNode?.nodeName??null,anchorOffset:selection.anchorOffset,
          focusNode:selection.focusNode?.nodeName??null,focusOffset:selection.focusOffset,isCollapsed:selection.isCollapsed}:null,
        tiptap:state?{selection:state.selection.toJSON(),selectionConstructor:state.selection.constructor.name,
          docSize:state.doc.content.size,isEditable:tiptap.isEditable}:null};
    },label);
    const initial=await snapshot("initial");
    await save("nested-sheet-before-reference-removal",{parent,child,parentBefore,childBefore,...initial});
    const referenceEvidence={parent,child,parentMarkdown,...initial};
    console.log("NESTED_SHEET_REFERENCE_DOM",JSON.stringify(referenceEvidence));
    await save("diagnostics/nested-sheet-reference-dom",referenceEvidence);
    const dom=initial.dom;
    assert.equal(dom.length,2);
    assert.ok(dom[0].className.includes("node-subpage"));
    assert.equal(dom[1].text,"Parent content");

    stage="observe parent paragraph click selection";
    await followingBlock.click();
    const afterClick=await snapshot("following-paragraph-click");
    await save("nested-sheet-reference-selection-click",{parent,child,...afterClick});

    stage="observe platform start-of-line selection";
    await page.keyboard.press(platform()==="darwin"?"Meta+ArrowLeft":"Home");
    const afterLineStart=await snapshot(platform()==="darwin"?"Meta+ArrowLeft":"Home");
    await save("nested-sheet-reference-selection-line-start",{parent,child,...afterLineStart});

    stage="observe ArrowLeft before reference removal";
    await page.keyboard.press("ArrowLeft");
    const afterArrowLeft=await snapshot("ArrowLeft");
    await save("nested-sheet-reference-selection-arrow-left",{parent,child,...afterArrowLeft});

    stage="restore real node selection from the gap cursor";
    // The pinned browser trace shows the normal ArrowLeft gesture leaves a
    // gapcursor at the start of the selected atom. Reverse that movement.
    await page.keyboard.press("ArrowRight");
    await expect(block).toHaveClass(/ProseMirror-selectednode/,options);
    const selected=await snapshot("ArrowRight");
    await save("nested-sheet-reference-selection-restored",{parent,child,...selected});
    assert.equal(selected.tiptap?.selection.type,"node");
    assert.equal(selected.tiptap?.selection.anchor,0);
    assert.ok(selected.focused);
    stage="delete selected reference with normal keyboard";
    await page.keyboard.press("Backspace");
    await expect(card).toHaveCount(0,options);
    await expect(editor(page)).toBeFocused(options);
    await expect.poll(async()=>String((await get(parent)).payload.content?.markdown??""),options).not.toContain(child);
    const parentAfterRemoval=await get(parent);
    assert.ok(String(parentAfterRemoval.payload.content?.markdown).includes("Parent content"),"deletion must preserve other parent text");
    assert.ok(parentAfterRemoval.version>parentBefore.version,"parent reference removal did not commit a new version");
    assert.deepEqual(await get(child),childBefore,"removing the parent reference changed the child entity");
    assert.ok(!String(parentAfterRemoval.payload.content?.markdown??"").includes(child),"removed parent Markdown still contains child id");

    stage="undo parent reference removal";
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async()=>String((await get(parent)).payload.content?.markdown??""),options).toContain(child);
    await expect(editor(page).locator(".subpage-card")).toHaveCount(1,options);
    const parentAfterUndo=await get(parent);
    assert.ok(parentAfterUndo.version>parentAfterRemoval.version,"parent reference Undo did not commit a new version");
    const restoredMarkdown=String(parentAfterUndo.payload.content?.markdown??"");
    // TipTap round-trip normalization observed on the pinned browser run:
    // a single leading newline before the page directive is removed.
    const normalizedLeadingNewline=parentMarkdown.startsWith("\n:::page ")&&restoredMarkdown===parentMarkdown.slice(1);
    assert.ok(restoredMarkdown===parentMarkdown||normalizedLeadingNewline,"Undo must restore all parent Markdown except the observed single leading newline");
    assert.ok(restoredMarkdown.includes("Parent content"),"Undo did not retain the other parent text");
    assert.equal((restoredMarkdown.match(new RegExp(child,"g"))??[]).length,1,"Undo did not restore exactly one child reference");
    await page.reload({waitUntil:"load"});
    const restoredCard=editor(page).locator(".subpage-card");
    await expect(restoredCard).toHaveCount(1,options);
    await restoredCard.click();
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
    assert.equal(String((await get(parent)).payload.content?.markdown??""),restoredMarkdown,"owner canonical Markdown changed after reopen");
    assert.deepEqual(await get(child),childBefore,"owner child record changed after reopen");
    await save("nested-sheet-lifecycle-result",{
      parent,child,parentVersionBefore:parentBefore.version,parentVersionAfterRemoval:parentAfterRemoval.version,
      parentVersionAfterUndo:parentAfterUndo.version,childRecordUnchanged:true,parentReferenceRemoved:true,
      parentReferenceUndoRestored:true,normalizedLeadingNewline,ownerReopenedExactChild:true,independentReaderReload:true,
      childEntityDeletionActionFoundInEditor:false,childEntityDeletionGap:"no child entity deletion action found in editor",
      distinction:"The original PageProvider contract exposes list/get/create but no delete operation; deleting this parent reference leaves the child entity unchanged.",
    });
    console.log("NESTED_SHEET_REFERENCE_UNDO_PASS",JSON.stringify({parent,child,parentVersionBefore:parentBefore.version,parentVersionAfterUndo:parentAfterUndo.version,childRecordUnchanged:true,normalizedLeadingNewline,independentReaderReload:true,childEntityDeletionGap:"no child entity deletion action found in editor"}));
  } catch(error) {
    console.error("NESTED_SHEET_STAGE_FAILURE",JSON.stringify({stage,error:String(error)}));
    throw error;
  } finally {
    await Promise.allSettled([reader?.close(),client?.close()].filter(Boolean));
  }
}
