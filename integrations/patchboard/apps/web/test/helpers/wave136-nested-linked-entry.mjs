import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function createNestedLinkedFolder({page,origin,boardId,editor,ops,typeBody,rootBody,originalBody,thirdBody,opt}){
  const local=origin+"/local/"+boardId,ids=[];
  const folderIds=[];
  for(const [x,y,x2,y2] of [[580,310,850,580],[270,310,520,580]]){
    const parent=folderIds[0]??null;
    await navigateStyled(page,parent?local+"?root_id="+parent:local);
    await page.getByRole("button",{name:"More actions",exact:true}).click();
    await page.getByRole("menuitem",{name:/^Sub-board/}).click();
    await expect(page.getByRole("menu")).toHaveCount(0,opt);
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x2,y2,{steps:10});await page.mouse.up();
    const findFolder=async()=>(await ops()).find(op=>op.type==="node.add"&&op.node.type==="folder"&&!folderIds.includes(op.node.id))?.node??null;
    await expect.poll(findFolder,opt).not.toBeNull();
    const node=await findFolder();
    assert.equal(node.data?.parentId??null,parent);
    folderIds.push(node.id);
    await page.keyboard.press("Escape");await page.keyboard.press("Escape");
  }
  const [outer,folder]=folderIds;
  const layer=local+"?root_id="+folder;
  const surface=id=>local+"/sheets/"+id+"?root_id="+folder;
  for(const [x,y,x2,y2] of [[300,300,485,520],[540,300,725,520],[780,300,965,520]]){
    await navigateStyled(page,layer);
    await page.getByRole("button",{name:"Note",exact:true}).click();
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x2,y2,{steps:10});await page.mouse.up();
    const find=async()=>(await ops()).find(op=>op.type==="node.add"&&op.node.type==="sheet"&&op.node.data?.parentId===folder&&!ids.includes(op.node.id))?.node.id??null;
    await expect.poll(find,opt).not.toBeNull();ids.push(await find());
    await page.keyboard.press("Escape");
  }
  const [root,leaf,third]=ids;
  for(const [id,body] of [[root,rootBody],[leaf,originalBody],[third,thirdBody]]){
    await navigateStyled(page,surface(id));
    await typeBody(page,body);
    await expect.poll(async()=>(await ops()).some(op=>op.type==="node.update"&&op.id===id&&op.patch?.content===body),opt).toBe(true);
  }
  await navigateStyled(page,layer);
  const control=body=>page.getByTitle("Double-click to edit",{exact:true}).filter({has:page.getByText(body,{exact:true})});
  const bodies=[rootBody,originalBody,thirdBody];
  const bounds=[];
  for(const body of bodies){
    await expect(control(body)).toBeVisible(opt);
    const box=await control(body).boundingBox();assert.ok(box);bounds.push(box);
  }
  assert.ok(bounds[0].x<bounds[1].x&&bounds[1].x<bounds[2].x);
  const links=[];
  // The actual Sheet DOM body intercepts pointerdown, so use the
  // exposed bottom-caption margins already qualified in Waves132/133.
  for(let i=0;i<2;i++){
    const a=bounds[i],b=bounds[i+1];
    await page.getByRole("button",{name:"Connector",exact:true}).click();
    const start={x:a.x+a.width-2,y:a.y+a.height+12};
    const end={x:b.x+2,y:b.y+b.height+12};
    const exposed=await page.evaluate(({x,y})=>{
      const hit=document.elementFromPoint(x,y);
      return !!hit?.closest("[data-canvas-host]")&&!hit.closest('[title="Double-click to edit"]');
    },start);
    assert.ok(exposed,"Sheet's canvas margin must be exposed for each real connector gesture");
    await page.mouse.move(start.x,start.y);
    await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:18});await page.mouse.up();
    const edge=async()=>(await ops()).find(op=>op.type==="edge.add"&&!links.some(link=>link.id===op.edge.id))?.edge??null;
    await expect.poll(edge,opt).not.toBeNull();
    const attached=await edge();
    assert.ok(attached.id&&attached.source?.nodeId===ids[i]&&attached.target?.nodeId===ids[i+1],JSON.stringify(attached));
    assert.equal(attached.data?.parentId,folder);
    links.push(attached);
    await page.keyboard.press("Escape");
  }
  assert.equal((await ops()).filter(op=>op.type==="edge.add").length,2);
  assert.equal(new Set([outer,folder,root,leaf,third,...links.map(link=>link.id)]).size,7);
  return {outer,folder,root,leaf,third,link:links[0].id,secondLink:links[1].id,anchors:links.map(link=>({id:link.id,source:link.source,target:link.target}))};
}
