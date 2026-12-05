import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function openWebResultReader({owner,viewer,board,origin,api,authorize,connect,success}){
  assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
  const invite=await api(owner.page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
  const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
  const joined=await api(viewer.page,"join",{board_id:board,token});assert.equal(joined.status,200);
  assert.equal((await api(viewer.page,"canvas?board_id="+board)).body.role,"viewer");
  const reader=await connect(await authorize(viewer,board,"board:read","Wave95 web-result independent Viewer"));
  const names=(await reader.listTools()).tools.map(t=>t.name);
  assert.ok(names.includes("get_canvas_entity")&&names.includes("list_canvas_entities"));
  assert.ok(!names.includes("write_note")&&!names.includes("update_canvas_entity")&&!names.includes("patch_canvas_entity"));
  const get=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  const list=async()=> (await reader.callTool({name:"list_canvas_entities",arguments:{board_id:board,limit:500}}).then(success)).entities;
  return {async absent(id){assert.equal(await get(id),null);assert.deepEqual(await list(),[])},
    async readAfterReload(row){
      const page=viewer.page,opt={timeout:30000};
      await navigateStyled(page,origin+"/boards/"+board);
      await page.reload({waitUntil:"load"});
      const actual=await get(row.id);
      assert.deepEqual(actual,row);assert.deepEqual(await list(),[row]);
      const native=await api(page,"canvas/entity?board_id="+board+"&entity_id="+row.id);
      assert.equal(native.status,200);assert.deepEqual(native.body,row);
      await expect(page.getByRole("button",{name:row.payload.label.markdown,exact:true})).toBeVisible(opt);
      await expect(page.locator(".ProseMirror").getByRole("link",{name:"Fixture source",exact:true})).toHaveAttribute("href","https://example.com/wave95-controlled",opt);
      return {independentViewer:true,readOnlyOAuth:true,sameId:true,sameVersion:true,sameWriter:true,canonicalExact:true,viewerReload:true,sourceVisible:true};
    },close:()=>reader.close()};
}
