import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function verifyLinkedTwoNoteViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt}){
  const page=owner.page,view=viewer.page;
  assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
  assert.equal((await api(view,"canvas?board_id="+boardId)).status,403);
  const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});
  assert.equal(invite.status,201);
  assert.equal((await api(view,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave135 independent linked two-note reader"));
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
    const rootFolder=committed.find(r=>r.id===folder);
    assert.equal(rootFolder.payload.style.type,"folder");assert.equal(rootFolder.version,1);assert.equal(rootFolder.payload.parentId??null,null);
    for(const id of [root,leaf,link,third,secondLink])assert.equal(committed.find(r=>r.id===id).payload.parentId,folder);
    assert.deepEqual(await canonical(view),committed);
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
    return {deniedBeforeSharing:true,independentViewerReload:true,readOnlyAllThreeNotes:true,mcpExactAllSix:true};
  }finally{await reader.close()}
}
