import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
const opt={timeout:30000};
export async function quotaSnapshot(page,api,board){
  const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);assert.equal(r.body.board_id,board);return r.body.entities;
}
export const quotaRows=(rows,type)=>rows.filter(r=>r.kind==="node"&&r.payload.type==="note"&&r.payload.style?.type===type);
export async function assertQuotaBadges(page,applet,sandbox){
  await expect(page.getByRole("button",{name:"More actions",exact:true})).toBeVisible(opt);
  await page.getByRole("button",{name:"More actions",exact:true}).click();
  const menu=page.getByRole("menu");
  await expect(menu.getByRole("menuitem",{name:/^Applet/}).getByText(applet,{exact:true})).toBeVisible(opt);
  await expect(menu.getByRole("menuitem",{name:/^Code sandbox/}).getByText(sandbox,{exact:true})).toBeVisible(opt);
  await page.keyboard.press("Escape");await expect(menu).toHaveCount(0,opt);
}
async function drag(page,type){
  await page.getByRole("button",{name:"More actions",exact:true}).click();
  await page.getByRole("menuitem",{name:type==="applet"?/^Applet/:/^Code sandbox/}).click();
  await expect(page.getByRole("menu")).toHaveCount(0,opt);
  const host=page.locator("[data-canvas-host]");await expect(host).toBeVisible(opt);
  const box=await host.boundingBox();assert.ok(box);
  // Start on unobstructed canvas, away from menus and already-created nodes.
  const point=await host.evaluate(el=>{
    const r=el.getBoundingClientRect();
    for(const [x,y] of [[.25,.35],[.25,.65],[.55,.35],[.55,.65],[.15,.22],[.72,.25]]){
      const a={x:r.left+r.width*x,y:r.top+r.height*y},b={x:a.x+220,y:a.y+130};
      const blank=p=>{const target=document.elementFromPoint(p.x,p.y);return target&&el.contains(target)&&!target.closest("[data-node-id],button,[role=menu],input,textarea")};
      if(b.x<r.right-35&&b.y<r.bottom-35&&blank(a)&&blank(b))return {a,b};
    }
    return null;
  });
  assert.ok(point,"No unobstructed drag region in disposable canvas");
  await page.mouse.move(point.a.x,point.a.y);await page.mouse.down();await page.mouse.move(point.b.x,point.b.y,{steps:10});await page.mouse.up();
}
export async function quotaToolbarProof({owner,board,emptyFolder,origin,api,save}){
  const page=owner.page,root=origin+"/boards/"+board,folder=root+"?root_id="+emptyFolder;
  await navigateStyled(page,root);await assertQuotaBadges(page,"9/10","29/30");
  await navigateStyled(page,folder);await assertQuotaBadges(page,"9/10","29/30");
  const created={};
  for(const [type,cap] of [["applet",10],["code-sandbox",30]]){
    const before=quotaRows(await quotaSnapshot(page,api,board),type);
    const response=page.waitForResponse(r=>r.url().endsWith("/canvas/create")&&r.request().method()==="POST"&&r.request().postDataJSON().payload?.style?.type===type);
    await drag(page,type);const committed=await response;assert.equal(committed.status(),201);
    const entity=await committed.json();assert.equal(entity.version,1);assert.equal(entity.payload.parentId,emptyFolder);
    assert.ok(!before.some(r=>r.id===entity.id));created[type]=entity.id;
    await expect.poll(async()=>quotaRows(await quotaSnapshot(page,api,board),type).length,opt).toBe(cap);
    await page.keyboard.press("Escape");await page.keyboard.press("Escape");
    // Reload in the empty-at-start layer and attempt one more real gesture.
    await navigateStyled(page,folder);
    await assertQuotaBadges(page,"10/10",type==="applet"?"29/30":"30/30");
    let attempted=0;const listener=r=>{if(r.url().endsWith("/canvas/create")&&r.method()==="POST")attempted++};
    page.on("request",listener);
    try{
      await drag(page,type);
      await expect(page.getByText(new RegExp("You've reached this board's "+(type==="applet"?"applet":"code sandbox")+" limit"))).toBeVisible(opt);
      assert.equal(attempted,0);assert.equal(quotaRows(await quotaSnapshot(page,api,board),type).length,cap);
    }finally{page.off("request",listener)}
    await page.keyboard.press("Escape");await page.keyboard.press("Escape");
  }
  await navigateStyled(page,root);await assertQuotaBadges(page,"10/10","30/30");
  await navigateStyled(page,folder);await assertQuotaBadges(page,"10/10","30/30");
  const result={board,emptyFolder,created,rootAndFolderCounts:true,realDrag:true,clientGuardNoRequest:true,reload:true};
  await save("wave72-toolbar-result",result);console.log("WAVE72_TOOLBAR_PASS",JSON.stringify(result));return created;
}
