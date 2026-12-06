import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function verifyNestedSheetViewer({owner,viewer,origin,boardId,root,middle,leaf,committed,editedBody,middleBody,rootBody,editor,canonical,api,authorize,connect,success,opt}){
  const page=owner.page,view=viewer.page;
  assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
  assert.equal((await api(view,"canvas?board_id="+boardId)).status,403);
  const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});
  assert.equal(invite.status,201);
  assert.equal((await api(view,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave129 independent nested Sheet reader"));
  try{
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(!names.includes("patch_canvas_entity"));
    const listed=success(await reader.callTool({name:"list_canvas_entities",arguments:{board_id:boardId,limit:500}}));
    assert.deepEqual(listed.entities.sort((a,b)=>a.id.localeCompare(b.id)),committed);
    for(const row of committed)assert.deepEqual(success(await reader.callTool({name:"get_canvas_entity",arguments:{board_id:boardId,entity_id:row.id}})),row);
    assert.equal(committed.find(r=>r.id===middle).payload.sheetParentId,root);
    assert.equal(committed.find(r=>r.id===leaf).payload.sheetParentId,middle);
    assert.deepEqual(await canonical(view),committed);
    const url=id=>origin+"/boards/"+boardId+"/sheets/"+id;
    const readonly=async(id,body)=>{
      await expect(view).toHaveURL(url(id),opt);
      await expect(editor(view)).toContainText(body,opt);
      await expect(editor(view)).toHaveAttribute("contenteditable","false",opt);
    };
    await navigateStyled(view,url(root));
    await readonly(root,rootBody);
    await expect(editor(view).locator(".subpage-card")).toHaveCount(1,opt);
    await editor(view).locator(".subpage-card").click();
    await readonly(middle,middleBody);
    await expect(editor(view).locator(".subpage-card")).toHaveCount(1,opt);
    await editor(view).locator(".subpage-card").click();
    await readonly(leaf,editedBody);
    await view.reload({waitUntil:"load"});
    await readonly(leaf,editedBody);
    return {deniedBeforeSharing:true,independentViewerReload:true,readOnlyAllThree:true,mcpExactAllThree:true};
  }finally{await reader.close()}
}
