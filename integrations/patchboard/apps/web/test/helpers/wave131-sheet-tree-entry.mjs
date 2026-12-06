import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {createSiblingSheetLeaves,assertSiblingLeafRestored} from "./wave130-sibling-sheet-entry.mjs";

export async function createMixedDepthSheetTree({page,origin,boardId,root,editor,ops,typeBody,rootBody,middleBody,branchBody,originalBody,opt}){
  // Create the two real root children, then add a real nested page to
  // the second one. No synthetic IDB writes or canonical setup shortcuts.
  const {middle,leaf:branch}=await createSiblingSheetLeaves({page,origin,boardId,root,editor,ops,typeBody,rootBody,middleBody,originalBody:branchBody,opt});
  const local=id=>origin+"/local/"+boardId+"/sheets/"+id;
  await expect(page).toHaveURL(local(branch),opt);
  const edit=editor(page);
  await expect(edit).toContainText(branchBody,opt);
  await edit.click();await edit.press("End");await edit.press("Enter");await edit.pressSequentially("/subpage");
  await page.getByRole("button",{name:"Sub-page",exact:true}).click();
  await expect.poll(()=>new URL(page.url()).pathname.split("/sheets/")[1],opt).not.toBe(branch);
  const leaf=new URL(page.url()).pathname.split("/sheets/")[1];
  assert.ok(leaf&&new Set([root,middle,branch,leaf]).size===4);
  await expect.poll(async()=>(await ops()).some(op=>op.type==="node.add"&&op.node.id===leaf&&op.node.data?.parentId===branch),opt).toBe(true);
  await typeBody(page,originalBody);
  await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===leaf&&op.patch?.content===originalBody),opt).toBe(true);
  await navigateStyled(page,local(root));
  await expect(editor(page).locator(".subpage-card")).toHaveCount(2,opt);
  const bodies=new Map([[middle,middleBody],[branch,branchBody]]),seen=new Set();
  for(let i=0;i<2;i++){
    await editor(page).locator(".subpage-card").nth(i).click();
    await expect.poll(()=>new URL(page.url()).pathname.split("/sheets/")[1],opt).not.toBe(root);
    const id=new URL(page.url()).pathname.split("/sheets/")[1];
    assert.ok(bodies.has(id)&&!seen.has(id));seen.add(id);
    await expect(editor(page)).toContainText(bodies.get(id),opt);
    await expect(editor(page).locator(".subpage-card")).toHaveCount(id===branch?1:0,opt);
    if(id===branch){
      await editor(page).locator(".subpage-card").click();
      await expect(page).toHaveURL(local(leaf),opt);
      await expect(editor(page)).toContainText(originalBody,opt);
    }
    await navigateStyled(page,local(root));
  }
  assert.equal(seen.size,2);
  await navigateStyled(page,local(leaf));
  await expect(editor(page)).toContainText(originalBody,opt);
  return {middle,branch,leaf};
}

// The original header action must navigate to this exact nested leaf.
export const assertMixedDepthLeafRestored=assertSiblingLeafRestored;
