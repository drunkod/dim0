import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {navigateStyled} from "./styled-navigation.mjs";

// Exercise the shipped composer, capture, and BYOK serializer. Only the
// external provider is intercepted; no real key or screenshot leaves this browser.
export async function viewportVisionProof({owner,board,origin,authorize,connect,success,save}){
  const page=owner.page, opt={timeout:30000}, url=origin+"/boards/"+board;
  const endpoint="https://api.openai.com/v1/chat/completions";
  const client=await connect(await authorize(owner,board,"board:read board:write","Viewport vision QA"));
  const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const note=randomUUID(), results=[];
  let observed=null, responseLabel="";
  await page.route(endpoint,async route=>{
    const body=route.request().postDataJSON();
    if(await fulfillContextSummary(route,body))return;
    const user=body.messages.at(-1);
    const parts=Array.isArray(user.content)?user.content:[{type:"text",text:user.content}];
    const images=parts.filter(p=>p.type==="image_url").map(p=>p.image_url.url);
    const text=parts.filter(p=>p.type==="text").map(p=>p.text).join("\n");
    const oldImages=body.messages.slice(0,-1).some(m=>Array.isArray(m.content)&&m.content.some(p=>p.type==="image_url"));
    const bytes=images[0]?Buffer.from(images[0].split(",")[1]??"","base64"):null;
    observed={model:body.model,count:images.length,hasInstruction:text.includes("<board_screenshot>"),oldImages,
      png:!!bytes&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
      width:bytes&&bytes.length>24?bytes.readUInt32BE(16):0,height:bytes&&bytes.length>24?bytes.readUInt32BE(20):0,
      byteLength:bytes?.length??0};
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta:{content:responseLabel}}]})+"\n\ndata: [DONE]\n\n"});
  });
  async function settings(model,enabled){
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    const id=page.getByLabel("Model ID",{exact:true});
    await expect(id).toBeEnabled(opt);
    await page.getByLabel("Provider",{exact:true}).selectOption("openai");
    await id.fill(model);
    await page.getByLabel("Provider API key").fill("synthetic-vision-proof");
    const flag=page.getByRole("checkbox",{name:"Send board screenshots to the selected provider"});
    if(enabled)await flag.check();else await flag.uncheck();
    await page.getByRole("button",{name:"Done",exact:true}).click();
  }
  async function turn(label,model,enabled,expected){
    await settings(model,enabled);
    observed=null;responseLabel="Vision fixture "+label+" complete.";
    await page.getByLabel("Ask this board").fill("Fixture "+label+": explain the current board.");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText(responseLabel,opt);
    assert.ok(observed,label+" did not reach provider transport");
    assert.equal(observed.count,expected,label);
    assert.equal(observed.hasInstruction,expected===1,label);
    assert.equal(observed.oldImages,false,label+" replayed a prior screenshot");
    if(expected){assert.ok(observed.png&&observed.width>16&&observed.height>16&&observed.byteLength>100,label+" invalid PNG");}
    results.push({label,...observed});
    console.log("VIEWPORT_VISION_CASE",JSON.stringify(results.at(-1)));
  }
  try{
    await page.setViewportSize({width:1192,height:756});
    await navigateStyled(page,url);
    await turn("empty","gpt-5.5",true,0);
    await call("write_note",{id:note,title:"Vision fixture note",markdown:"Visible drawing context",note_type:"rectangle",x:20,y:90});
    await navigateStyled(page,url+"?center="+note);
    await expect(page.locator("[data-canvas-host] canvas").first()).toBeVisible(opt);
    await turn("off","gpt-5.5",false,0);
    await turn("on","gpt-5.5",true,1);
    await turn("unsupported-model","fixture-text-model",true,0);
    await page.evaluate(()=>localStorage.setItem("dim0_vision_board_context","0"));
    await turn("global-opt-out","gpt-5.5",true,0);
    await page.evaluate(()=>localStorage.removeItem("dim0_vision_board_context"));
    // The local capture helper calls Canvas.toBlob. Fail only capture, not rendering.
    await page.evaluate(()=>{window.__visionOriginalToBlob=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(cb){cb(null);};});
    try{await turn("capture-failure","gpt-5.5",true,0);}
    finally{await page.evaluate(()=>{HTMLCanvasElement.prototype.toBlob=window.__visionOriginalToBlob;delete window.__visionOriginalToBlob;});}
    const retained=await page.evaluate(async()=>{
      const db=await new Promise((ok,no)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
      try{
        const rows=await new Promise((ok,no)=>{const r=db.transaction("chat_messages","readonly").objectStore("chat_messages").getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
        const text=JSON.stringify(rows);
        return {count:rows.length,hasScreenshot:text.includes("data:image/")||text.includes("<board_screenshot>"),hasKey:text.includes("synthetic-vision-proof")};
      }finally{db.close();}
    });
    assert.ok(retained.count>=12);
    assert.equal(retained.hasScreenshot,false);assert.equal(retained.hasKey,false);
    await save("viewport-vision-result",{cases:results,retained,actualCapture:true,syntheticProvider:true});
    console.log("VIEWPORT_VISION_PASS",JSON.stringify({cases:results.length,retained}));
  }finally{await page.unroute(endpoint);await client.close();}
}
