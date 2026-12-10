import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function createLinkedLocalFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,opt}){
  const local=origin+"/local/"+boardId,ids=[];
  await page.getByRole("button",{name:"More actions",exact:true}).click();
  await page.getByRole("menuitem",{name:/^Sub-board/}).click();
  await expect(page.getByRole("menu")).toHaveCount(0,opt);
  await page.mouse.move(350,260);await page.mouse.down();await page.mouse.move(690,550,{steps:10});await page.mouse.up();
  const findFolder=async()=>(await ops()).find(op=>op.type==="node.add"&&op.node.type==="folder")?.node.id??null;
  await expect.poll(findFolder,opt).not.toBeNull();const folder=await findFolder();
  await page.keyboard.press("Escape");await page.keyboard.press("Escape");
  const layer=local+"?root_id="+folder;
  const surface=id=>local+"/sheets/"+id+"?root_id="+folder;
  for(const [x,y,x2,y2] of [[300,300,550,520],[650,300,900,520]]){
    await navigateStyled(page,layer);
    await page.getByRole("button",{name:"Note",exact:true}).click();
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x2,y2,{steps:10});await page.mouse.up();
    const find=async()=>(await ops()).find(op=>op.type==="node.add"&&op.node.type==="sheet"&&op.node.data?.parentId===folder&&!ids.includes(op.node.id))?.node.id??null;
    await expect.poll(find,opt).not.toBeNull();ids.push(await find());
    await page.keyboard.press("Escape");
  }
  const [root,leaf]=ids;
  for(const [id,body] of [[root,rootBody],[leaf,originalBody]]){
    await navigateStyled(page,surface(id));
    await typeBody(page,body);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===id&&op.patch?.content===body),opt).toBe(true);
  }
  await navigateStyled(page,layer);
  const control=body=>page.getByTitle("Double-click to edit",{exact:true}).filter({has:page.getByText(body,{exact:true})});
  await expect(control(rootBody)).toBeVisible(opt);
  await expect(control(originalBody)).toBeVisible(opt);
  const a=await control(rootBody).boundingBox(),b=await control(originalBody).boundingBox();
  assert.ok(a&&b&&b.x>a.x);
  // Sheet content has a pointer-events-auto DOM overlay; the bottom 24px
  // caption has 4px side margins. Start in the canvas-exposed right margin,
  // still within the original node bounds. Pointer capture then receives
  // the real drag and resolves the second note via the engine hit test.
  await page.getByRole("button",{name:"Connector",exact:true}).click();
  const start={x:a.x+a.width-2,y:a.y+a.height+12};
  const end={x:b.x+2,y:b.y+b.height+12};
  const exposed=await page.evaluate(({x,y})=>{
    const hit=document.elementFromPoint(x,y);
    return !!hit?.closest("[data-canvas-host]")&&!hit.closest('[title="Double-click to edit"]');
  },start);
  assert.ok(exposed,"Sheet's canvas margin must be exposed for the real connector gesture");
  await page.mouse.move(start.x,start.y);
  await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:18});await page.mouse.up();
  const edge=async()=>(await ops()).find(op=>op.type==="edge.add")?.edge??null;
  await expect.poll(edge,opt).not.toBeNull();
  const attached=await edge();
  assert.ok(attached.id&&attached.source?.nodeId===root&&attached.target?.nodeId===leaf,JSON.stringify(attached));
  assert.equal((await ops()).filter(op=>op.type==="edge.add").length,1);
  assert.equal(attached.data?.parentId,folder);
  assert.equal(new Set([folder,root,leaf,attached.id]).size,4);
  return {folder,root,leaf,link:attached.id,source:attached.source,target:attached.target};
}
