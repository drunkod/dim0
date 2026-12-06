import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Independent authorized Viewer; no owner's token or fabricated retrieval. */
export async function wave126IndependentFolderPdfReader({ownerPage,viewer,origin,api,authorize,connect,success,boardId,localHit,secondHit,expectedDocs,expectedParents,parentId,noteId,noteBody,noteCaption,secondEdit}){
  assert.equal(expectedDocs.length,2);assert.ok(expectedDocs.every(doc=>doc.pages===2));
  const issued=await api(ownerPage,"invite",{board_id:boardId,role:"viewer"});assert.equal(issued.status,201);
  const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
  const joined=await api(viewer.page,"join",{board_id:boardId,token});assert.equal(joined.status,200);
  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave126 independent nested PDF Viewer"));
  try{
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(names.includes("doc_search")&&names.includes("get_canvas_entity")&&names.includes("list_canvas_entities"));
    assert.ok(!names.includes("write_document")&&!names.includes("delete_canvas_entity"));
    const call=(name,args)=>reader.callTool({name,arguments:{board_id:boardId,...args}}).then(success);
    const expected={...localHit,documentVersion:1,entityVersion:1};
    const first=await call("doc_search",{query:"lighthouse"});assert.deepEqual(first,{results:[expected]});
    const decoy=await call("doc_search",{query:"decoy"});
    assert.deepEqual(decoy,{results:[{chunkId:localHit.docId+"#0",docId:localHit.docId,docTitle:localHit.docTitle,text:"PAGE ONE DECOY",page:1,documentVersion:1,entityVersion:1}]});
    const cobalt=await call("doc_search",{query:"observatory"});assert.deepEqual(cobalt,{results:[{...secondHit,documentVersion:1,entityVersion:1}]});
    const sapphire=await call("doc_search",{query:"sapphire"});assert.deepEqual(sapphire,{results:[{chunkId:secondHit.docId+"#0",docId:secondHit.docId,docTitle:secondHit.docTitle,text:"SAPPHIRE FIRST PAGE",page:1,documentVersion:1,entityVersion:1}]});
    const secondDocument=await call("get_canvas_entity",{entity_id:secondHit.docId});
    assert.equal(secondDocument.payload.id,secondHit.docId);assert.equal(secondDocument.payload.type,"document");assert.equal(secondDocument.version,1);assert.equal(secondDocument.payload.parentId,secondEdit.parentId);
    const entity=await call("get_canvas_entity",{entity_id:localHit.docId});
    assert.equal(entity.payload.id,localHit.docId);assert.equal(entity.payload.type,"document");assert.equal(entity.version,1);
    assert.equal(entity.payload.parentId,parentId);
    const ownerSnapshot=(await api(ownerPage,"canvas?board_id="+boardId)).body;
    const viewerSnapshot=(await api(viewer.page,"canvas?board_id="+boardId)).body;
    assert.equal(ownerSnapshot.entities.length,6);assert.equal(viewerSnapshot.entities.length,6);
    assert.deepEqual(viewerSnapshot.entities,ownerSnapshot.entities);
    assert.deepEqual(Object.fromEntries(ownerSnapshot.entities.map(row=>[row.id,row.payload.parentId??null])),expectedParents);
    for(const row of ownerSnapshot.entities){
      assert.equal(row.version,[noteId,secondEdit.id].includes(row.id)?2:1);assert.deepEqual(await call("get_canvas_entity",{entity_id:row.id}),row);
    }
    assert.equal(ownerSnapshot.entities.find(row=>row.id===noteId).payload.content.markdown,noteBody);
    assert.equal(ownerSnapshot.entities.find(row=>row.id===noteId).payload.label.markdown,noteCaption);
    const second=ownerSnapshot.entities.find(row=>row.id===secondEdit.id);
    assert.equal(second.payload.content.markdown,secondEdit.body);assert.equal(second.payload.label.markdown,secondEdit.caption);
    assert.equal(second.payload.parentId,secondEdit.parentId);
    const boards=(await api(ownerPage,"boards")).body.boards;assert.equal(boards.filter(row=>row.board_id===boardId).length,1);
    await navigateStyled(viewer.page,origin+"/boards/"+boardId+"?root_id="+parentId);
    const doc=viewer.page.locator("[data-document-id]").filter({has:viewer.page.getByText(localHit.docTitle,{exact:true})});
    await expect(doc).toHaveCount(1,{timeout:30000});assert.equal(await doc.getAttribute("data-document-id"),localHit.docId);
    await viewer.page.reload({waitUntil:"load"});await expect(doc).toHaveCount(1,{timeout:30000});
    await expect(viewer.page.getByText(noteBody,{exact:true})).toBeVisible({timeout:30000});
    await expect(viewer.page.getByText(noteCaption,{exact:true})).toBeVisible({timeout:30000});
    await navigateStyled(viewer.page,origin+"/boards/"+boardId+"?root_id="+secondEdit.parentId);
    await expect(viewer.page.getByText(secondEdit.body,{exact:true})).toBeVisible({timeout:30000});
    await expect(viewer.page.getByText(secondEdit.caption,{exact:true})).toBeVisible({timeout:30000});
    const cobaltCard=viewer.page.locator("[data-document-id]").filter({has:viewer.page.getByText(secondHit.docTitle,{exact:true})});
    await expect(cobaltCard).toHaveCount(1,{timeout:30000});assert.equal(await cobaltCard.getAttribute("data-document-id"),secondHit.docId);
    await viewer.page.reload({waitUntil:"load"});await expect(viewer.page.getByText(secondEdit.body,{exact:true})).toBeVisible({timeout:30000});
    await expect(cobaltCard).toHaveCount(1,{timeout:30000});assert.equal(await cobaltCard.getAttribute("data-document-id"),secondHit.docId);
    const after=await call("doc_search",{query:"lighthouse"});assert.deepEqual(after,first);
    const cobaltAfter=await call("doc_search",{query:"observatory"});assert.deepEqual(cobaltAfter,cobalt);
    assert.deepEqual(await call("get_canvas_entity",{entity_id:secondHit.docId}),secondDocument);
    const afterEntity=await call("get_canvas_entity",{entity_id:localHit.docId});assert.deepEqual(afterEntity,entity);
    const reloaded=(await api(viewer.page,"canvas?board_id="+boardId)).body;assert.deepEqual(reloaded.entities,ownerSnapshot.entities);
    return {parentId,expectedParents,nestedHierarchyVerified:true,readOnlyMcp:true,independentViewer:true,reloaded:true,exactCitation:after.results[0],pageOneCitation:decoy.results[0],entityVersion:entity.version,
      secondExactCitation:cobaltAfter.results[0],secondPageOneCitation:sapphire.results[0],secondDocumentVersion:secondDocument.version,documentCount:2,boardCount:1,noteVersions:[2,2],noteBody,noteCaption,secondEdit,viewerRestMatchesOwner:true};
  }finally{await reader.close()}
}
