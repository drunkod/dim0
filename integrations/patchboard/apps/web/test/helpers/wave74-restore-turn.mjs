import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

const provider="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
export async function restoreTurn({page,board,command,decision,label,expectedStatus}){
  let round=0,toolResult,restorePosts=0;
  const observe=r=>{if(new URL(r.url()).pathname==="/patchboard-private/api/canvas/restore-latest"&&r.method()==="POST")restorePosts++};
  const stream=(route,delta)=>route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  const handler=async route=>{
    const body=route.request().postDataJSON();
    if(await fulfillContextSummary(route,body))return;
    if(round++===0){
      assert.ok(body.tools.some(t=>t.function.name==="restore_latest_note_revision"));
      return stream(route,{tool_calls:[{index:0,id:"wave74-"+label,type:"function",function:{name:"restore_latest_note_revision",arguments:JSON.stringify(command)}}]});
    }
    assert.equal(round,2);toolResult=JSON.parse(body.messages.at(-1).content);
    return stream(route,{content:"Wave74 finished "+label});
  };
  page.on("request",observe);await page.route(provider,handler);
  try{
    await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
    await page.getByLabel("Ask this board").fill("Restore the disposable folder: "+label);
    await page.getByRole("button",{name:"Send",exact:true}).click();
    const dialog=page.getByRole("alertdialog");
    await expect(dialog).toContainText("Restore the previous note revision?",opt);
    await expect(dialog).toContainText(command.entity_id,opt);
    assert.equal(restorePosts,0,"Must not issue a restore before confirmation");
    const response=decision==="allow"?page.waitForResponse(r=>new URL(r.url()).pathname==="/patchboard-private/api/canvas/restore-latest"&&r.request().method()==="POST"):null;
    await dialog.getByRole("button",{name:decision==="allow"?"Allow once":"Don't allow",exact:true}).click();
    let result=null;
    if(response){
      const r=await response;assert.equal(r.status(),expectedStatus);
      assert.deepEqual(r.request().postDataJSON(),{board_id:board,...command});
      result=await r.json();
    }
    await expect(page.getByRole("log")).toContainText("Wave74 finished "+label,opt);
    assert.equal(round,2);assert.equal(restorePosts,decision==="allow"?1:0);
    if(decision==="deny")assert.deepEqual(toolResult,{ok:false,error:"tool_rejected",tool:"restore_latest_note_revision",message:"user_declined"});
    else if(expectedStatus===200)assert.deepEqual(toolResult,result);
    else {assert.equal(toolResult.ok,false);assert.match(toolResult.message,/409/);}
    return {result,restorePosts};
  }finally{page.off("request",observe);await page.unroute(provider,handler);}
}
