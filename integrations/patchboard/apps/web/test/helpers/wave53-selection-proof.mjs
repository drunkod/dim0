import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
const endpoint="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
export async function wave53SelectionProof({owner,board,origin,api,authorize,connect,success,save}){
  const page=owner.page,writer=await connect(await authorize(owner,board,"board:read board:write","Wave53 selection context"));
  const id=randomUUID(),peer=randomUUID(),body="SELECTION_BODY_"+randomUUID();
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const records=async()=> (await api(page,"canvas?board_id="+board)).body.entities;
  const observed=[];let phase="on";
  const provider=async route=>{
    const req=route.request().postDataJSON(),last=req.messages.filter(m=>m.role==="user").at(-1),sys=req.messages.find(m=>m.role==="system");
    const plain=typeof last.content==="string"?last.content:last.content.filter(p=>p.type==="text").map(p=>p.text).join("\n");
    const current=sys.content+"\n"+plain;
    const ids=plain.match(/"selected_entity_ids":(\[[^\]]*\])/);
    assert.ok(ids,"current request has explicit selection IDs");
    assert.deepEqual(JSON.parse(ids[1]),phase==="on"?[id]:[]);
    assert.equal(current.includes(body),phase==="on");
    assert.ok(current.includes(board)&&current.includes("Independent inventory note"));
    assert.equal(current.includes("Selected and active entities:"),phase==="on");
    observed.push({phase,selectedIds:JSON.parse(ids[1]),selectedBody:current.includes(body),boardInventory:true});
    const chunk=(delta,finish_reason=null)=>({id:"wave53",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk({role:"assistant",content:"Wave53 selection "+phase}))+"\n\ndata: "+JSON.stringify(chunk({},"stop"))+"\n\ndata: [DONE]\n\n"});
  };
  try{
    await call("write_note",{id,title:"Selected distinctive note",markdown:body,x:0,y:0,note_type:"rectangle"});
    await call("write_note",{id:peer,title:"Independent inventory note",markdown:"Ordinary body",x:500,y:0,note_type:"rectangle"});
    const before=await records();
    await page.setViewportSize({width:1280,height:820});
    await navigateStyled(page,origin+"/boards/"+board+"?center="+id);
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-selection-key");
    const vision=page.getByRole("checkbox",{name:"Send board screenshots to the selected provider"});
    if(await vision.count())await vision.uncheck();
    await page.getByRole("button",{name:"Done",exact:true}).click();
    await page.route(endpoint,provider);
    const toggle=page.getByRole("button",{name:"Toggle selected nodes context",exact:true});
    await expect(toggle).toBeVisible(opt);
    await expect(toggle).toHaveAttribute("aria-pressed","true");
    const send=async()=>{await page.getByLabel("Ask this board").fill("Check selection "+phase);await page.getByRole("button",{name:"Send",exact:true}).click();await expect(page.getByRole("log")).toContainText("Wave53 selection "+phase,opt);await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);};
    await send();
    await toggle.click();await expect(toggle).toHaveAttribute("aria-pressed","false");
    phase="off";await send();
    await toggle.click();await expect(toggle).toHaveAttribute("aria-pressed","true");
    assert.deepEqual(await records(),before);
    await save("wave53-selection-result",{observed,canvasUnchanged:true,scriptedProvider:true,originalProfile:"Original signed-in toggle source at 1bf00bae; original local-only runtime had no toggle; no matched original signed-in backend run"});
    console.log("WAVE53_SELECTION_PASS");
  }finally{await page.unroute(endpoint,provider).catch(()=>{});await writer.close();}
}
