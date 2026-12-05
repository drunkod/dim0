import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
const opt={timeout:30000};
export async function seedActivityGeometry({page,board,api}){
  for(const [title,x] of [["Wave81 overview alpha",-4000],["Wave81 overview beta",4000]]){
    const made=await api(page,"canvas/write-note",{board_id:board,id:randomUUID(),title,markdown:title,note_type:"rectangle",x,y:0});
    assert.equal(made.status,201);
  }
}
const inside=(r,w,h)=>r&&r.x>=-1&&r.y>=-1&&r.x+r.width<=w+1&&r.y+r.height<=h+1;
const overlap=(a,b)=>a&&b&&Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>1;
export async function activityGeometryProof({page,width,height,evidence,phase}){
  const mode=page.getByTestId("jazz-observation-mode"),status=page.getByTestId("jazz-external-activity");
  const ask=page.getByLabel("Ask this board",{exact:true}),send=page.getByRole("button",{name:"Send",exact:true});
  const summary=page.locator("summary").filter({hasText:"Board contents"});
  const disclaimer=page.locator('[data-coachmark="ai-island"]').getByText("AI can make mistakes. Verify important details carefully.",{exact:true});
  if(phase==="compact"){
    const fit=page.getByRole("button",{name:"Fit board",exact:true});
    await expect(fit).toBeVisible(opt);
    // A read-only fit may occur before hydration; do not retry mutations.
    await expect.poll(async()=>{await fit.click();return summary.isVisible()},opt).toBe(true);
    await expect(summary).toBeVisible(opt);
  }
  let boxes;
  const valid=()=>{
    const {mode,status,ask,send,summary,disclaimer}=boxes;
    const elements=[mode,status,ask,send,...(phase==="compact"?[summary,disclaimer]:[])];
    return elements.every(r=>inside(r,width,height))&&!overlap(mode,ask)&&!overlap(mode,send)&&!overlap(ask,send)&&
      (phase!=="compact"||!overlap(summary,mode)&&!overlap(summary,ask)&&!overlap(summary,send)&&!overlap(summary,disclaimer));
  };
  await expect.poll(async()=>{
    const [m,s,a,b,c,d]=await Promise.all([mode.boundingBox(),status.boundingBox(),ask.boundingBox(),send.boundingBox(),
      phase==="compact"?summary.boundingBox():Promise.resolve(null),phase==="compact"?disclaimer.boundingBox():Promise.resolve(null)]);
    boxes={mode:m,status:s,ask:a,send:b,summary:c,disclaimer:d};return valid();
  },opt).toBe(true);
  assert.ok(valid(),JSON.stringify({width,phase,boxes}));
  await page.screenshot({path:join(evidence,"wave81-en-"+width+"-"+phase+".png"),animations:"disabled"});
  let pointerOpened=null;
  if(phase==="compact"){
    const hit=await summary.evaluate(el=>{const r=el.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return at===el||el.contains(at)});
    assert.equal(hit,true,"Board contents pointer intercepted");
    const b=await summary.boundingBox();assert.ok(b);await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
    pointerOpened=await summary.evaluate(el=>el.parentElement.open);assert.equal(pointerOpened,true);
    await expect(summary.locator("..").getByText("Wave81 overview alpha",{exact:true})).toBeVisible(opt);
    await expect(summary.locator("..").getByText("Wave81 overview beta",{exact:true})).toBeVisible(opt);
    await page.screenshot({path:join(evidence,"wave81-en-"+width+"-contents.png"),animations:"disabled"});
    await page.mouse.click(b.x+b.width/2,b.y+b.height/2);assert.equal(await summary.evaluate(el=>el.parentElement.open),false);
  }
  return {boxes,pointerOpened,insideViewport:true,noOverlap:true};
}
