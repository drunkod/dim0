import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// Create both siblings in the real root editor; retain the first page
// reference while inserting the second. Inspect only read-only local oplog.
export async function createSiblingSheetLeaves({page,origin,boardId,root,editor,ops,typeBody,rootBody,middleBody,originalBody,opt}){
  const local=id=>origin+"/local/"+boardId+"/sheets/"+id;
  await navigateStyled(page,local(root));
  await typeBody(page,rootBody);
  await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===root&&op.patch?.content===rootBody),opt).toBe(true);
  const createChild=async(count,body)=>{
    await expect(page).toHaveURL(local(root),opt);
    const edit=editor(page);
    await expect(edit.locator(".subpage-card")).toHaveCount(count,opt);
    await edit.locator("p").filter({hasText:rootBody}).first().click();
    await page.keyboard.press("End");await page.keyboard.press("Enter");
    await page.keyboard.type("/subpage");
    await page.getByRole("button",{name:"Sub-page",exact:true}).click();
    await expect.poll(()=>new URL(page.url()).pathname.split("/sheets/")[1],opt).not.toBe(root);
    const child=new URL(page.url()).pathname.split("/sheets/")[1];
    assert.ok(child&&child!==root);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.add"&&op.node.id===child&&op.node.data?.parentId===root),opt).toBe(true);
    await typeBody(page,body);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===child&&op.patch?.content===body),opt).toBe(true);
    await navigateStyled(page,local(root));
    await expect(editor(page)).toContainText(rootBody,opt);
    await expect(editor(page).locator(".subpage-card")).toHaveCount(count+1,opt);
    return child;
  };
  const middle=await createChild(0,middleBody);
  const leaf=await createChild(1,originalBody);
  assert.notEqual(middle,leaf);
  const bodies=new Map([[middle,middleBody],[leaf,originalBody]]);
  const seen=new Set();
  for(let i=0;i<2;i++){
    await editor(page).locator(".subpage-card").nth(i).click();
    await expect.poll(()=>new URL(page.url()).pathname.split("/sheets/")[1],opt).not.toBe(root);
    const id=new URL(page.url()).pathname.split("/sheets/")[1];
    assert.ok(bodies.has(id)&&!seen.has(id));seen.add(id);
    await expect(editor(page)).toContainText(bodies.get(id),opt);
    await navigateStyled(page,local(root));
    await expect(editor(page).locator(".subpage-card")).toHaveCount(2,opt);
  }
  assert.equal(seen.size,2);
  await navigateStyled(page,local(leaf));
  await expect(editor(page)).toContainText(originalBody,opt);
  return {middle,leaf};
}

// Verify actual destination, not a manual navigation to the expected page.
export async function assertSiblingLeafRestored({page,origin,boardId,leaf,editor,editedBody,opt}){
  await expect(page).toHaveURL(origin+"/boards/"+boardId+"/sheets/"+leaf,opt);
  await expect(editor(page)).toContainText(editedBody,opt);
  await expect(editor(page)).toHaveAttribute("contenteditable","true",opt);
}
