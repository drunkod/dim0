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
  const reloadStyled=async p=>{
    await p.reload({waitUntil:"load"});
    const styled=()=>p.evaluate(()=>{
      const links=Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
      return links.some(link=>new URL(link.href).pathname.includes("/assets/index-"))&&
        links.every(link=>{try{return !!link.sheet&&link.sheet.cssRules.length>0;}catch{return false;}});
    });
    try{await expect.poll(styled,{timeout:5000}).toBe(true)}
    catch{console.log("BROWSER_READ_ONLY_RELOAD_STYLESHEET_RETRY");await navigateStyled(p,p.url())}
  };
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
    await reloadStyled(page);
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
    // ArrowLeft can land directly on the atom or on its adjacent gap,
    // depending on the browser selection transition. Reverse only when
    // it has not already selected the exact real node.
    const alreadySelected=afterArrowLeft.tiptap?.selection.type==="node"&&afterArrowLeft.tiptap?.selection.anchor===0&&afterArrowLeft.dom[0]?.className.includes("ProseMirror-selectednode")&&afterArrowLeft.focused;
    if(!alreadySelected)await page.keyboard.press("ArrowRight");
    await expect(block).toHaveClass(/ProseMirror-selectednode/,options);
    const selected=await snapshot(alreadySelected?"ArrowLeft-direct-node":"ArrowRight");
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
    await reloadStyled(page);
    const restoredCard=editor(page).locator(".subpage-card");
    await expect(restoredCard).toHaveCount(1,options);
    await restoredCard.click();
    await expect(page).toHaveURL(origin+"/boards/"+board+"/sheets/"+child,options);
    await expect(editor(page)).toContainText(body,options);
    assert.deepEqual(await get(child),childBefore,"parent reference Undo changed the child canonical record");

    stage="independent reader reload after reference Undo";
    await navigateStyled(other,parentUrl);
    await reloadStyled(other);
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
    stage="cross-layer existing page reference and stale edit";
    const remoteFolder=randomUUID(),remotePage=randomUUID(),remoteTitle="Cross-layer destination",remoteBody="Cross-layer original body";
    const folderRecord=await call("create_folder",{id:remoteFolder,title:"Reference destination folder",x:900,y:0});
    const destination=await call("write_note",{id:remotePage,title:remoteTitle,markdown:remoteBody,note_type:"sheet",parent_id:remoteFolder,x:20,y:20});
    assert.equal(destination.payload.parentId,remoteFolder);
    const independentRead=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
    const inventory=()=>call("list_canvas_entities",{limit:500}).then(result=>result.entities.map(e=>e.id).sort());
    const beforeIds=await inventory();
    const sourceBefore=await get(child),destinationBefore=await get(remotePage);
    const childUrl=origin+"/boards/"+board+"/sheets/"+child,remoteUrl=origin+"/boards/"+board+"/sheets/"+remotePage;
    await navigateStyled(page,childUrl);
    const sourceEditor=editor(page);
    await expect(sourceEditor).toHaveAttribute("contenteditable","true",options);
    await expect(sourceEditor).toContainText(body,options);
    await sourceEditor.click();
    await sourceEditor.press(platform()==="darwin"?"Meta+ArrowRight":"End");
    await sourceEditor.press("Enter");
    await sourceEditor.pressSequentially("@"+remoteTitle,{delay:30});
    const choice=page.locator(".page-search-menu").getByRole("button",{name:remoteTitle,exact:true});
    await expect(choice).toHaveCount(1,options);await choice.click();
    const ref=sourceEditor.locator(".page-ref").filter({hasText:remoteTitle});
    await expect(ref).toHaveCount(1,options);await expect(ref).toBeEnabled(options);
    const hoverResults=[];
    const assertPreview=async(p,chip,title,tag)=>{
      await chip.hover();
      const card=p.locator('[data-slot="hover-card-content"]').filter({hasText:remoteBody});
      await expect(card).toBeVisible(options);
      await expect(card.getByText(title,{exact:true})).toBeVisible(options);
      await expect(card.getByText(remoteBody,{exact:true})).toBeVisible(options);
      hoverResults.push({tag,title,snippet:remoteBody});
      await p.screenshot({path:join(evidence,"diagnostics","page-reference-hover-"+tag+".png"),animations:"disabled"});
      await p.mouse.move(1,1);await expect(card).toBeHidden(options);
    };
    await assertPreview(page,ref,remoteTitle,"before");

    const referenceMarkdown="["+remoteTitle+"](page://"+remotePage+")";
    await expect.poll(async()=>String((await get(child)).payload.content?.markdown??""),options).toContain(referenceMarkdown);
    const sourceAfter=await get(child);
    assert.ok(sourceAfter.version>sourceBefore.version);
    assert.ok(sourceAfter.payload.content.markdown.includes(body));
    assert.deepEqual(await inventory(),beforeIds,"existing-page mention created or removed an entity");
    assert.deepEqual(await get(remotePage),destinationBefore);
    assert.deepEqual(await get(remoteFolder),folderRecord);
    await reloadStyled(page);await expect(ref).toBeEnabled(options);await ref.click();
    await expect(page).toHaveURL(remoteUrl,options);await expect(editor(page)).toContainText(remoteBody,options);
    await reloadStyled(page);await expect(page).toHaveURL(remoteUrl,options);
    await expect(editor(page)).toContainText(remoteBody,options);
    await navigateStyled(other,childUrl);
    const viewerRef=editor(other).locator(".page-ref").filter({hasText:remoteTitle});
    await expect(viewerRef).toBeEnabled(options);await viewerRef.click();
    await expect(other).toHaveURL(remoteUrl,options);await reloadStyled(other);
    await expect(editor(other)).toContainText(remoteBody,options);
    await expect(editor(other)).toHaveAttribute("contenteditable","false",options);
    assert.deepEqual(await independentRead(remotePage),destinationBefore);
    assert.deepEqual(await independentRead(child),sourceAfter);
    const stale=await client.callTool({name:"patch_canvas_entity",arguments:{board_id:board,entity_id:child,expected_version:sourceBefore.version,request_id:randomUUID(),field_patch:{content_markdown:"Stale reference overwrite"}}});
    assert.equal(stale.isError,true,JSON.stringify(stale));
    assert.match(JSON.stringify(stale),/CONFLICT|VERSION/i);
    assert.deepEqual(await get(child),sourceAfter);assert.deepEqual(await independentRead(child),sourceAfter);
    assert.deepEqual(await get(remotePage),destinationBefore);assert.deepEqual(await get(remoteFolder),folderRecord);
    assert.deepEqual(await inventory(),beforeIds);
    await save("nested-sheet-cross-layer-result",{parent,child,remoteFolder,remotePage,sourceVersionBefore:sourceBefore.version,sourceVersionAfter:sourceAfter.version,
      existingMention:true,originalBodyPreserved:true,oneReference:true,noDuplicateEntity:true,ownerExactUrlReload:true,viewerExactUrlReload:true,
      independentMcp:true,staleRejected:true,destinationAndFolderUnchanged:true});
    console.log("NESTED_SHEET_CROSS_LAYER_PASS",JSON.stringify({child,remoteFolder,remotePage,staleRejected:true}));
    stage="renamed and moved referenced Sheet, history and breadcrumb";
    const renamedTitle="Renamed cross-layer destination",nextFolder=randomUUID(),nextFolderTitle="Moved reference folder";
    const nextFolderRecord=await call("create_folder",{id:nextFolder,title:nextFolderTitle,x:1400,y:0});
    await call("patch_canvas_entity",{entity_id:remotePage,expected_version:destinationBefore.version,request_id:randomUUID(),field_patch:{label_markdown:renamedTitle}});
    const renamed=await get(remotePage);
    assert.equal(renamed.version,destinationBefore.version+1);
    assert.deepEqual(renamed.payload,{...destinationBefore.payload,version:renamed.version,label:{markdown:renamedTitle}});
    const move={entities:[{entity_id:remotePage,expected_version:renamed.version}],parent_id:nextFolder,request_id:randomUUID()};
    const movedReceipt=await call("move_canvas_entities",move),moved=await get(remotePage);
    assert.deepEqual(moved.payload,{...renamed.payload,version:renamed.version+1,parentId:nextFolder});
    assert.equal(moved.version,renamed.version+1);
    assert.deepEqual(await call("move_canvas_entities",move),{...movedReceipt,replayed:true});
    assert.deepEqual(await independentRead(remotePage),moved);
    assert.deepEqual(await get(child),sourceAfter);
    assert.deepEqual(await get(remoteFolder),folderRecord);
    assert.deepEqual(await get(nextFolder),nextFolderRecord);
    assert.deepEqual(await inventory(),[...beforeIds,nextFolder].sort());
    await navigateStyled(page,childUrl);
    const renamedRef=editor(page).locator(".page-ref").filter({hasText:renamedTitle});
    await expect(renamedRef).toHaveCount(1,options);await expect(renamedRef).toBeEnabled(options);
    await assertPreview(page,renamedRef,renamedTitle,"after-rename");
    await renamedRef.click();
    await expect(page).toHaveURL(remoteUrl,options);await expect(editor(page)).toContainText(remoteBody,options);
    const breadcrumb=page.getByRole("navigation",{name:"Breadcrumb",exact:true});
    await expect(breadcrumb).toContainText(renamedTitle,options);
    await page.goBack({waitUntil:"domcontentloaded"});
    await expect(page).toHaveURL(childUrl,options);await expect(renamedRef).toBeEnabled(options);
    await page.goForward({waitUntil:"domcontentloaded"});
    await expect(page).toHaveURL(remoteUrl,options);await expect(editor(page)).toContainText(remoteBody,options);
    await navigateStyled(other,childUrl);
    const viewerRenamed=editor(other).locator(".page-ref").filter({hasText:renamedTitle});
    await expect(viewerRenamed).toBeEnabled(options);await assertPreview(other,viewerRenamed,renamedTitle,"viewer-reopen");await viewerRenamed.click();
    await expect(other).toHaveURL(remoteUrl,options);await reloadStyled(other);
    await expect(editor(other)).toContainText(remoteBody,options);
    await expect(other.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText(renamedTitle,options);
    assert.deepEqual(await independentRead(remotePage),moved);
    assert.deepEqual(await independentRead(child),sourceAfter);
    await save("nested-sheet-renamed-moved-result",{child,remotePage,oldFolder:remoteFolder,nextFolder,version:moved.version,
      sourceReferenceUnchanged:true,liveTitleResolved:true,ownerHistoryBackForward:true,ownerAndViewerBreadcrumb:true,
      independentMcp:true,moveReplay:true,exactUrlUnchanged:true});
    console.log("NESTED_SHEET_RENAME_MOVE_PASS",JSON.stringify({remotePage,nextFolder,version:moved.version}));
    await navigateStyled(other,childUrl);
    await assertPreview(other,viewerRenamed,renamedTitle,"viewer-after-destination-reload");
    assert.deepEqual(await independentRead(remotePage),moved);assert.deepEqual(await independentRead(child),sourceAfter);
    await save("nested-sheet-hover-result",{remotePage,hoverResults,originalReferenceMarkupUnchanged:true,independentViewer:true});
    console.log("NESTED_SHEET_HOVER_PASS");


  } catch(error) {
    console.error("NESTED_SHEET_STAGE_FAILURE",JSON.stringify({stage,error:String(error)}));
    throw error;
  } finally {
    await Promise.allSettled([reader?.close(),client?.close()].filter(Boolean));
  }
}
