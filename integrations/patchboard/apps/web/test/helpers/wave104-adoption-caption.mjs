import assert from "node:assert/strict";
import {expect} from "@playwright/test";

// Actual native caption editor, with exact persisted note identity from read-only oplog.
export async function saveMovedCaption({page,noteId,body,previous,next,readOps}){
  const opt={timeout:30000};
  const before=await readOps();
  await page.bringToFront();
  const sheet=page.getByTitle("Double-click to edit",{exact:true}).filter({has:page.getByText(body,{exact:true})});
  await expect(sheet).toHaveCount(1,opt);
  const wrapper=sheet.locator("..");
  const caption=wrapper.getByRole("button",{name:previous,exact:true});
  await expect(caption).toHaveCount(1,opt);await expect(caption).toBeVisible(opt);
  await caption.click();
  const input=wrapper.locator('input[placeholder="Untitled"]');
  await expect(input).toHaveCount(1,opt);await expect(input).toBeFocused(opt);
  await input.fill(next);await input.press("Enter");
  await expect(wrapper.getByRole("button",{name:next,exact:true})).toBeVisible(opt);
  await expect.poll(async()=> (await readOps()).some(row=>row.seq>(before.at(-1)?.seq??0)&&
    row.batch.ops.some(op=>op.type==="node.update"&&op.id===noteId&&op.patch?.data?.label?.markdown===next)),opt).toBe(true);
  const after=await readOps();
  assert.deepEqual(after.slice(0,before.length),before);
  assert.equal(after.length,before.length+1);
  const last=after.at(-1);assert.equal(last.seq,(before.at(-1)?.seq??0)+1);
  assert.equal(last.batch.ops.length,1);
  const op=last.batch.ops[0];assert.equal(op.type,"node.update");assert.equal(op.id,noteId);
  assert.deepEqual(Object.keys(op.patch),["data"]);
  assert.deepEqual(op.patch.data,{...op.prev.data,label:{...op.prev.data?.label,markdown:next}});
  return {caption:next,operation:last};
}
