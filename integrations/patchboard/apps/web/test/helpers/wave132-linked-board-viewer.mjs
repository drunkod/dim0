import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function verifyLinkedBoardViewer({owner,viewer,origin,boardId,root,link,leaf,committed,editedBody,rootBody,editor,canonical,api,authorize,connect,success,opt}){
  const page=owner.page,view=viewer.page;
  assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
  assert.equal((await api(view,"canvas?board_id="+boardId)).status,403);
  const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});
  assert.equal(invite.status,201);
  assert.equal((await api(view,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave132 independent linked-board reader"));
  try{
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(!names.includes("patch_canvas_entity"));
    const listed=success(await reader.callTool({name:"list_canvas_entities",arguments:{board_id:boardId,limit:500}}));
    assert.deepEqual(listed.entities.sort((a,b)=>a.id.localeCompare(b.id)),committed);
    for(const row of committed)assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:boardId,entity_id:row.id}})),row);
    const connector=committed.find(r=>r.id===link);
    assert.equal(connector.kind,"link");assert.equal(connector.version,1);
    assert.equal(connector.payload.source,root);assert.equal(connector.payload.target,leaf);
    assert.deepEqual(await canonical(view),committed);
    await navigateStyled(view,origin+"/boards/"+boardId);
    await expect(view.getByText(rootBody,{exact:true})).toBeVisible(opt);
    await expect(view.getByText(editedBody,{exact:true})).toBeVisible(opt);
    await view.reload({waitUntil:"load"});
    await expect(view.getByText(rootBody,{exact:true})).toBeVisible(opt);
    await expect(view.getByText(editedBody,{exact:true})).toBeVisible(opt);
    assert.deepEqual(await canonical(view),committed);
    for(const [id,body] of [[root,rootBody],[leaf,editedBody]]){
      await navigateStyled(view,origin+"/boards/"+boardId+"/sheets/"+id);
      await expect(editor(view)).toContainText(body,opt);
      await expect(editor(view)).toHaveAttribute("contenteditable","false",opt);
    }
    return {deniedBeforeSharing:true,independentViewerReload:true,readOnlyBothNotes:true,mcpExactAllThree:true};
  }finally{await reader.close()}
}
