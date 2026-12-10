import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// All nodes and page references are created through the actual editor. No
// synthetic IndexedDB writes or direct server creation in the browser proof.
export async function createNestedSheetLeaf({page,origin,boardId,root,editor,ops,typeBody,rootBody,middleBody,originalBody,opt}){
  const local=id=>origin+"/local/"+boardId+"/sheets/"+id;
  const createChild=async(parent,body)=>{
    await navigateStyled(page,local(parent));
    await typeBody(page,body);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===parent&&op.patch?.content===body),opt).toBe(true);
    const edit=editor(page);
    await edit.click();await edit.press("End");await edit.press("Enter");await edit.pressSequentially("/subpage");
    await page.getByRole("button",{name:"Sub-page",exact:true}).click();
    await expect.poll(()=>new URL(page.url()).pathname.split("/sheets/")[1],opt).not.toBe(parent);
    const child=new URL(page.url()).pathname.split("/sheets/")[1];
    assert.ok(child&&child!==parent);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.add"&&op.node.id===child&&op.node.data?.parentId===parent),opt).toBe(true);
    return child;
  };
  const middle=await createChild(root,rootBody);
  const leaf=await createChild(middle,middleBody);
  assert.notEqual(root,leaf);
  await typeBody(page,originalBody);
  await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===leaf&&op.patch?.content===originalBody),opt).toBe(true);
  await navigateStyled(page,local(root));
  await expect(editor(page).locator(".subpage-card")).toHaveCount(1,opt);
  await editor(page).locator(".subpage-card").click();
  await expect(page).toHaveURL(local(middle),opt);
  await expect(editor(page)).toContainText(middleBody,opt);
  await expect(editor(page).locator(".subpage-card")).toHaveCount(1,opt);
  await editor(page).locator(".subpage-card").click();
  await expect(page).toHaveURL(local(leaf),opt);
  await expect(editor(page)).toContainText(originalBody,opt);
  return {middle,leaf};
}

// Verify the actual destination of the header action; do not navigate to the
// expected synced URL to conceal an incorrect post-cutover route.
export async function assertNestedLeafRestored({page,origin,boardId,leaf,editor,editedBody,opt}){
  await expect(page).toHaveURL(origin+"/boards/"+boardId+"/sheets/"+leaf,opt);
  await expect(editor(page)).toContainText(editedBody,opt);
  await expect(editor(page)).toHaveAttribute("contenteditable","true",opt);
}
