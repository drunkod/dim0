import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {nestedFixture} from "./wave74-nested-fixture.mjs";
import {restoreTurn} from "./wave74-restore-turn.mjs";
import {changedParentProof} from "./wave74-changed-parent-proof.mjs";
import {restoreHttpReplay} from "./wave74-restore-http-replay.mjs";

export async function nestedRevisionProof({owner,board,origin,api,save,observer}){
  const page=owner.page,opt={timeout:30000},url=origin+"/boards/"+board;
  const fixture=await nestedFixture({page,board,api,suffix:"positive",observer});
  await navigateStyled(page,url);
  const configureModel=async()=>{
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    const model=page.getByLabel("Model ID",{exact:true}),key=page.getByLabel("Provider API key");
    await expect(model).toBeEnabled(opt);
    await model.fill("fixture-model");
    await key.fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();
    await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
  };
  await configureModel();
  await restoreTurn({page,board,command:fixture.command,decision:"deny",label:"denied"});
  assert.equal(await fixture.get(fixture.childId),null);
  assert.deepEqual(await fixture.get(fixture.parentId),fixture.parent);
  assert.deepEqual(await fixture.get(fixture.siblingId),fixture.sibling);
  const {result}=await restoreTurn({page,board,command:fixture.command,decision:"allow",label:"allowed",expectedStatus:200});
  assert.equal(result.replayed,false);
  assert.deepEqual(result.entity,{...fixture.original,version:3,payload:{...fixture.original.payload,version:3}});
  await restoreHttpReplay({page,board,api,fixture,result});
  await navigateStyled(page,url+"?root_id="+fixture.childId);
  const crumb=page.getByRole("navigation",{name:"Breadcrumb",exact:true});
  const assertPath=async()=>{
    await expect(page).toHaveURL(u=>u.searchParams.get("root_id")===fixture.childId,opt);
    await expect(crumb).toContainText("Wave74 child positive",opt);
    const intermediate=crumb.getByRole("button",{name:"Show intermediate levels",exact:true});
    await expect(intermediate).toBeVisible(opt);
    await intermediate.click();
    await expect(page.getByRole("menuitem",{name:"Wave74 parent positive",exact:true})).toBeVisible(opt);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem",{name:"Wave74 parent positive",exact:true})).toHaveCount(0,opt);
  };
  await assertPath();
  await page.reload({waitUntil:"load"});
  await assertPath();
  assert.deepEqual(await fixture.get(fixture.childId),result.entity);
  assert.deepEqual(await fixture.get(fixture.parentId),fixture.parent);
  assert.deepEqual(await fixture.get(fixture.siblingId),fixture.sibling);
  const independent=observer?await observer.restored(fixture,result):null;
  if(independent)await save("wave94-independent-nested-revision-result",{boardId:board,parentId:fixture.parentId,childId:fixture.childId,...independent,httpReplay:true,ownerBreadcrumbAfterReload:true});
  await save("wave74-positive-restoration-result",{boardId:board,parentId:fixture.parentId,childId:fixture.childId,version:3,declineNoWrite:true,confirmedNativeRestore:true,exactPayload:true,httpReplay:true,rootAndChildBreadcrumbAfterReload:true,emptyChild:true,unrelatedSiblingUnchanged:true});
  await navigateStyled(page,url);
  // A full navigation remounts the assistant. The synthetic key is deliberately
  // not remembered; configure it again through the ordinary settings UI.
  await configureModel();
  const conflict=await changedParentProof({page,board,api});
  await save("wave74-nested-revision-result",{boardId:board,parentId:fixture.parentId,childId:fixture.childId,version:3,declineNoWrite:true,confirmedNativeRestore:true,exactPayload:true,httpReplay:true,rootAndChildBreadcrumbAfterReload:true,emptyChild:true,unrelatedSiblingUnchanged:true,changedParent:conflict,scriptedProvider:true,independentExternalMcp:!!independent});
  console.log("WAVE74_NESTED_REVISION_PASS");
}
