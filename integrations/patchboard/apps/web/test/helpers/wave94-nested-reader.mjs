import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function openNestedReader({owner,viewer,board,origin,api,authorize,connect,success}){
  assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
  const invitation=await api(owner.page,"invite",{board_id:board,role:"viewer"});assert.equal(invitation.status,201);
  const token=new URL(invitation.body.invite_url).searchParams.get("invite");assert.ok(token);
  const joined=await api(viewer.page,"join",{board_id:board,token});assert.equal(joined.status,200);
  assert.equal((await api(viewer.page,"canvas?board_id="+board)).body.role,"viewer");
  const reader=await connect(await authorize(viewer,board,"board:read","Wave94 nested revision read-only Viewer"));
  const names=(await reader.listTools()).tools.map(t=>t.name);
  assert.ok(names.includes("get_canvas_entity")&&names.includes("list_canvas_entities"));
  assert.ok(!names.includes("restore_latest_note_revision")&&!names.includes("update_canvas_entity"));
  const call=(name,args)=>reader.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const get=id=>call("get_canvas_entity",{entity_id:id});
  const inventory=async()=> (await call("list_canvas_entities",{limit:500})).entities;
  const http=async id=>{const r=await api(viewer.page,"canvas/entity?board_id="+board+"&entity_id="+id);assert.equal(r.status,200);return r.body};
  const page=viewer.page,url=origin+"/boards/"+board,opt={timeout:30000};
  const exact=async(id,value)=>{assert.deepEqual(await get(id),value);assert.deepEqual(await http(id),value)};
  const breadcrumb=async f=>{
    await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===f.childId,opt);
    const crumb=page.getByRole("navigation",{name:"Breadcrumb",exact:true});
    await expect(crumb).toContainText("Wave74 child positive",opt);
    await crumb.getByRole("button",{name:"Show intermediate levels",exact:true}).click();
    await expect(page.getByRole("menuitem",{name:"Wave74 parent positive",exact:true})).toBeVisible(opt);
    await page.keyboard.press("Escape");
  };
  let before=false,deleted=false;
  return {
    async before(f){
      await exact(f.childId,f.original);await exact(f.parentId,f.parent);await exact(f.siblingId,f.sibling);
      const rows=await inventory();assert.ok(rows.some(x=>x.id===f.childId&&x.version===1&&x.payload.parentId===f.parentId));
      await navigateStyled(page,url+"?root_id="+f.childId);await breadcrumb(f);before=true;
    },
    async deleted(f){
      assert.ok(before);await exact(f.childId,null);
      assert.ok(!(await inventory()).some(x=>x.id===f.childId));
      await exact(f.parentId,f.parent);await exact(f.siblingId,f.sibling);
      const denied=await api(page,"canvas/restore-latest",{board_id:board,...f.command});assert.equal(denied.status,403);
      await exact(f.childId,null);deleted=true;
    },
    async restored(f,result){
      assert.ok(before&&deleted);assert.equal(result.entity.id,f.childId);assert.equal(result.entity.version,3);
      assert.equal(result.entity.payload.parentId,f.parentId);
      await exact(f.childId,result.entity);await exact(f.parentId,f.parent);await exact(f.siblingId,f.sibling);
      assert.equal((await inventory()).filter(x=>x.id===f.childId&&x.version===3&&x.payload.parentId===f.parentId).length,1);
      await navigateStyled(page,url+"?root_id="+f.childId);await breadcrumb(f);await page.reload({waitUntil:"load"});await breadcrumb(f);
      await exact(f.childId,result.entity);await exact(f.parentId,f.parent);await exact(f.siblingId,f.sibling);
      return {independentViewer:true,readOnlyOAuth:true,beforeDeleteVersion:1,absentAfterDelete:true,viewerRestoreDenied:true,restoredVersion:3,originalId:true,originalParent:true,siblingUnchanged:true,viewerBreadcrumbAfterReload:true};
    },
    close:()=>reader.close()
  };
}
