import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function saveMovedBody({page,url,noteId,previous,edit,readOps}){
  const before=await readOps(),body="Wave99 moved and edited note body";
  await navigateStyled(page,url);
  await expect(page.getByText(previous,{exact:true})).toBeVisible({timeout:30000});
  await edit(page,body,noteId,previous);
  const after=await readOps();
  assert.deepEqual(after.slice(0,before.length),before);
  assert.equal(after.length,before.length+1);
  const last=after.at(-1);
  assert.equal(last.seq,before.at(-1).seq+1);
  assert.equal(last.batch.ops.length,1);
  const op=last.batch.ops[0];
  assert.equal(op.type,"node.update");assert.equal(op.id,noteId);assert.equal(op.patch.content,body);
  return {body,operation:last};
}
