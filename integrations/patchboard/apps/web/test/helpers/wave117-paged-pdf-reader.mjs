import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Independent authorized Viewer; no owner's token or fabricated retrieval. */
export async function wave117IndependentPdfReader({ownerPage,viewer,origin,api,authorize,connect,success,boardId,localHit,expectedDocs}){
  assert.equal(expectedDocs.length,1);assert.equal(expectedDocs[0].pages,2);
  const issued=await api(ownerPage,"invite",{board_id:boardId,role:"viewer"});assert.equal(issued.status,201);
  const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
  const joined=await api(viewer.page,"join",{board_id:boardId,token});assert.equal(joined.status,200);
  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave117 independent paged PDF Viewer"));
  try{
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(names.includes("doc_search")&&names.includes("get_canvas_entity")&&names.includes("list_canvas_entities"));
    assert.ok(!names.includes("write_document")&&!names.includes("delete_canvas_entity"));
    const call=(name,args)=>reader.callTool({name,arguments:{board_id:boardId,...args}}).then(success);
    const expected={...localHit,documentVersion:1,entityVersion:1};
    const first=await call("doc_search",{query:"lighthouse"});assert.deepEqual(first,{results:[expected]});
    const decoy=await call("doc_search",{query:"decoy"});
    assert.deepEqual(decoy,{results:[{chunkId:localHit.docId+"#0",docId:localHit.docId,docTitle:localHit.docTitle,text:"PAGE ONE DECOY",page:1,documentVersion:1,entityVersion:1}]});
    const entity=await call("get_canvas_entity",{entity_id:localHit.docId});
    assert.equal(entity.payload.id,localHit.docId);assert.equal(entity.payload.type,"document");assert.equal(entity.version,1);
    const ownerSnapshot=(await api(ownerPage,"canvas?board_id="+boardId)).body;
    const viewerSnapshot=(await api(viewer.page,"canvas?board_id="+boardId)).body;
    assert.equal(ownerSnapshot.entities.length,1);assert.equal(viewerSnapshot.entities.length,1);
    assert.deepEqual(viewerSnapshot.entities,ownerSnapshot.entities);
    assert.equal(ownerSnapshot.entities[0].id,localHit.docId);assert.equal(ownerSnapshot.entities[0].version,1);
    const boards=(await api(ownerPage,"boards")).body.boards;assert.equal(boards.filter(row=>row.board_id===boardId).length,1);
    await navigateStyled(viewer.page,origin+"/boards/"+boardId);
    const doc=viewer.page.locator("[data-document-id]").filter({has:viewer.page.getByText(localHit.docTitle,{exact:true})});
    await expect(doc).toHaveCount(1,{timeout:30000});assert.equal(await doc.getAttribute("data-document-id"),localHit.docId);
    await viewer.page.reload({waitUntil:"load"});await expect(doc).toHaveCount(1,{timeout:30000});
    const after=await call("doc_search",{query:"lighthouse"});assert.deepEqual(after,first);
    const afterEntity=await call("get_canvas_entity",{entity_id:localHit.docId});assert.deepEqual(afterEntity,entity);
    const reloaded=(await api(viewer.page,"canvas?board_id="+boardId)).body;assert.deepEqual(reloaded.entities,ownerSnapshot.entities);
    return {readOnlyMcp:true,independentViewer:true,reloaded:true,exactCitation:after.results[0],pageOneCitation:decoy.results[0],entityVersion:entity.version,
      documentCount:1,boardCount:1,viewerRestMatchesOwner:true};
  }finally{await reader.close()}
}
