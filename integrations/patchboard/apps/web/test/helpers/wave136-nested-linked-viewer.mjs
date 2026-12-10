import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function verifyNestedLinkedViewer({owner,viewer,origin,boardId,outer,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt}){
  const page=owner.page,view=viewer.page;
  assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
  assert.equal((await api(view,"canvas?board_id="+boardId)).status,403);
  const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});
  assert.equal(invite.status,201);
  assert.equal((await api(view,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave136 independent nested linked reader"));
  try{
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(!names.includes("patch_canvas_entity"));
    const listed=success(await reader.callTool({name:"list_canvas_entities",arguments:{board_id:boardId,limit:500}}));
    assert.deepEqual(listed.entities.sort((a,b)=>a.id.localeCompare(b.id)),committed);
    for(const row of committed)assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:boardId,entity_id:row.id}})),row);
    for(const [id,body] of [[root,rootBody],[leaf,editedBody]]){
      const row=committed.find(r=>r.id===id);
      assert.equal(row.version,2);assert.equal(row.payload.content.markdown,body);
    }
    assert.equal(committed.find(r=>r.id===third).version,1);
    const connector=committed.find(r=>r.id===link);
    assert.equal(connector.kind,"link");assert.equal(connector.version,1);
    assert.equal(connector.payload.source,root);assert.equal(connector.payload.target,leaf);
    const second=committed.find(r=>r.id===secondLink);
    assert.equal(second.kind,"link");assert.equal(second.version,1);
    assert.equal(second.payload.source,leaf);assert.equal(second.payload.target,third);
    assert.equal(listed.entities.length,7);
    const outerFolder=committed.find(r=>r.id===outer),innerFolder=committed.find(r=>r.id===folder);
    assert.equal(outerFolder.kind,"node");assert.equal(outerFolder.payload.style.type,"folder");assert.equal(outerFolder.version,1);assert.equal(outerFolder.payload.parentId??null,null);
    assert.equal(innerFolder.kind,"node");assert.equal(innerFolder.payload.style.type,"folder");assert.equal(innerFolder.version,1);assert.equal(innerFolder.payload.parentId,outer);
    for(const id of [root,leaf,link,third,secondLink])assert.equal(committed.find(r=>r.id===id).payload.parentId,folder);
    assert.deepEqual(await canonical(view),committed);
    // Inspect both folder layers through the same independent viewer, then
    // prove the original inner layer and all three notes are still readable.
    await navigateStyled(view,origin+"/boards/"+boardId+"?root_id="+outer);
    await expect(view).toHaveURL(url=>url.pathname==="/boards/"+boardId&&url.searchParams.get("root_id")===outer,opt);
    await expect(view.getByText(rootBody,{exact:true})).toHaveCount(0,opt);
    await navigateStyled(view,origin+"/boards/"+boardId+"?root_id="+folder);
    await expect(view.getByText(rootBody,{exact:true})).toBeVisible(opt);
    await expect(view.getByText(editedBody,{exact:true})).toBeVisible(opt);
    await expect(view.getByText(thirdBody,{exact:true})).toBeVisible(opt);
    await view.reload({waitUntil:"load"});
    await expect(view).toHaveURL(url=>url.pathname==="/boards/"+boardId&&url.searchParams.get("root_id")===folder,opt);
    await expect(view.getByText(rootBody,{exact:true})).toBeVisible(opt);
    await expect(view.getByText(editedBody,{exact:true})).toBeVisible(opt);
    await expect(view.getByText(thirdBody,{exact:true})).toBeVisible(opt);
    assert.deepEqual(await canonical(view),committed);
    for(const [id,body] of [[root,rootBody],[leaf,editedBody],[third,thirdBody]]){
      await navigateStyled(view,origin+"/boards/"+boardId+"/sheets/"+id+"?root_id="+folder);
      await expect(editor(view)).toContainText(body,opt);
      await expect(editor(view)).toHaveAttribute("contenteditable","false",opt);
    }
    return {deniedBeforeSharing:true,independentViewerReload:true,readOnlyAllThreeNotes:true,mcpExactAllSeven:true,outerLayerChecked:true};
  }finally{await reader.close()}
}
