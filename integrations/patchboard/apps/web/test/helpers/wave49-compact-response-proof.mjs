import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {mkdir,writeFile} from "node:fs/promises";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function wave49CompactResponseProof({page,board,origin,call,nativeTools}){
  const old=page.viewportSize(),modelUrl="https://api.openai.com/v1/chat/completions";
  const answer="Wave 49 comparison answer. **Two fields** remain visible.";
  const prompt="Return the scripted Wave 49 comparison answer.",token="Wave 49 comparison answer.";
  const island=page.locator('[data-coachmark="ai-island"]'),card=page.locator("[data-assistant-answer]"),opt={timeout:30000};
  const out=process.env.DIM0_PERSISTENT_CATALOG_EVIDENCE;
  const result={scriptedProvider:true,viewport:[],modelCalls:0};
  const screenshot=async name=>{if(out){await mkdir(out,{recursive:true});await page.screenshot({path:join(out,name+".png"),animations:"disabled"});}};
  try{
    await page.setViewportSize({width:1192,height:756});
    // This is the real native model composer and transcript, not DOM injection.
    await page.unroute(modelUrl);
    await page.route(modelUrl,async route=>{
      const model=route.request().postDataJSON();if(await fulfillContextSummary(route,model))return;
      assert.deepEqual(model.tools.map(t=>t.function.name).sort(),nativeTools);
      result.modelCalls++;
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta:{content:answer}}]})+"\n\ndata: [DONE]\n\n"});
    });
    const picker=page.getByRole("combobox",{name:"Conversation",exact:true});
    if(await picker.isVisible())await page.getByRole("dialog",{name:"Board assistant",exact:true}).getByRole("button",{name:"Close",exact:true}).click();
    await expect(island).toBeVisible(opt);
    await island.getByLabel("Ask this board").fill(prompt);await island.getByRole("button",{name:"Send",exact:true}).click();
    await expect(card).toContainText(token,opt);
    for(const width of [1192,430]){
      await page.setViewportSize({width,height:756});
      await expect(island).toBeVisible(opt);await expect(card).toBeVisible(opt);
      const buttons=await card.getByRole("button").evaluateAll(els=>els.map(e=>({label:e.getAttribute("aria-label")||e.getAttribute("title")||e.textContent?.trim(),disabled:e.disabled,visible:e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0})));
      result.viewport.push({width,height:756,composerVisible:true,answerVisible:true,buttons,contextBadge:await island.getByText("@board",{exact:true}).isVisible(),attachment:await island.getByRole("button",{name:"Attach a document",exact:true}).isVisible()});
      await screenshot("jazz-"+width+"-answer");
    }
    await card.getByRole("button",{name:"Dismiss",exact:true}).click();await expect(card).toHaveCount(0,opt);
    result.dismissed=true;
    await island.getByRole("button",{name:"Open full chat",exact:true}).click();
    const drawer=page.getByRole("dialog",{name:"Board assistant",exact:true});
    await expect(drawer.getByRole("log")).toContainText(token,opt);result.drawer430=await drawer.boundingBox();
    await screenshot("jazz-430-drawer");await drawer.getByRole("button",{name:"Close",exact:true}).click();
    result.passed=true;
    if(out)await writeFile(join(out,"jazz-compact-response.json"),JSON.stringify(result,null,2));
    console.log("NATIVE_COMPACT_RESPONSE_COMPARISON_PASS",JSON.stringify(result));
  }finally{if(old)await page.setViewportSize(old);}
}
