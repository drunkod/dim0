import assert from "node:assert/strict";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

/** Exercise the real composer and interactive chart with controlled provider data. */
export async function nativeTradingAttachmentProof({owner,board,origin,save,evidence,diagnostics}){
  const page=owner.page,opt={timeout:30000};
  const provider="https://api.openai.com/v1/chat/completions";
  const financePattern="**/patchboard-private/api/finance/trading?*";
  const requests=[],results=[],errors=[];
  let turn=0;
  const guard=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));console.error(error);await route.abort().catch(()=>{});}};
  const model=guard(async route=>{
    const body=route.request().postDataJSON();
    if(await fulfillContextSummary(route,body))return;
    if(!body.tools?.length){await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Trading fixture board"},finish_reason:"stop"}]}});return;}
    assert.ok(body.tools.some(tool=>tool.function.name==="display_stock_widget"));
    const index=turn++;
    let delta;
    if(index>0){
      const result=JSON.parse(body.messages.at(-1).content);
      assert.deepEqual(result,{type:"display_stock_widget",symbol:index===1?"AAPL":"MSFT"});
      results.push(result);
    }
    if(index<2)delta={tool_calls:[{index:0,id:"trading-"+index,type:"function",function:{name:"display_stock_widget",arguments:JSON.stringify({symbol:index===0?"AAPL":"MSFT"})}}]};
    else if(index===2)delta={content:"Trading attachments ready."};
    else throw new Error("Unexpected trading model turn "+index);
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  });
  const finance=guard(async route=>{
    const url=new URL(route.request().url()),symbol=url.searchParams.get("symbol"),range=url.searchParams.get("range");
    assert.ok(["AAPL","MSFT"].includes(symbol));
    const unavailable=symbol==="MSFT"&&range==="5d";
    requests.push({symbol,range,status:unavailable?503:200});
    if(unavailable){await route.fulfill({status:503,json:{error:"Trading provider is not configured"}});return;}
    assert.equal(range,"1d");
    const price=symbol==="AAPL"?101.11:202.22;
    await route.fulfill({json:{trading_data:{points:[{t:1700000000,v:price-1},{t:1700000300,v:price}],
      snapshot:{ticker:symbol,currency:"USD",price,change:1,change_pct:1,prev_close:price-1,as_of:"2023-11-14T22:13:20.000Z"}}}});
  });
  const openChat=()=>page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
  const attachment=()=>page.getByRole("region",{name:"Trading attachment",exact:true});
  const toggle=()=>attachment().getByRole("button",{name:/Trading attachment/});
  try{
    await page.route(provider,model);await page.route(financePattern,finance);
    await diagnostics.step(page,"Native trading attachment switches quotes and exposes unavailable data",null,async()=>{
      await navigateStyled(page,origin+"/boards/"+board);
      await page.getByRole("button",{name:"Model settings",exact:true}).click();
      await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
      await page.getByLabel("Provider API key").fill("synthetic-test-key");
      await page.getByLabel("Remember provider keys on this device").check();
      await page.getByRole("button",{name:"Done",exact:true}).click();
      await openChat();
      await page.getByLabel("Ask this board").fill("Attach trading charts for AAPL and MSFT");
      await page.getByRole("button",{name:"Send",exact:true}).click();
      await expect(page.getByRole("log")).toContainText("Trading attachments ready.",opt);
      await expect(toggle()).toContainText("AAPL, MSFT",opt);
      await expect(toggle()).toHaveAttribute("aria-expanded","false");
      assert.equal(requests.length,0);
      await toggle().click();
      await expect(attachment()).toContainText("101.11",opt);
      await attachment().getByRole("button",{name:"MSFT",exact:true}).click();
      await expect(attachment()).toContainText("202.22",opt);
      await expect(attachment()).not.toContainText("101.11");
      await attachment().getByRole("button",{name:"5D",exact:true}).click();
      await expect(attachment().getByRole("alert")).toContainText("Trading provider is not configured",opt);
      await expect(attachment()).not.toContainText("202.22");
      assert.ok(requests.some(r=>r.symbol==="AAPL"&&r.range==="1d"&&r.status===200));
      assert.ok(requests.some(r=>r.symbol==="MSFT"&&r.range==="1d"&&r.status===200));
      assert.ok(requests.some(r=>r.symbol==="MSFT"&&r.range==="5d"&&r.status===503));
      await page.screenshot({path:join(evidence,"diagnostics","native-trading-unavailable.png"),animations:"disabled"});
      const before=requests.length;
      await navigateStyled(page,origin+"/boards/"+board);
      await openChat();
      await expect(toggle()).toContainText("AAPL, MSFT",opt);
      await expect(toggle()).toHaveAttribute("aria-expanded","false");
      assert.equal(requests.length,before);
      assert.equal(turn,3);assert.deepEqual(errors,[]);
      await save("native-trading-result",{passed:true,controlledService:true,liveProvider:false,requests,results,reload:true,collapsedNoRequest:true});
      console.log("NATIVE_TRADING_ATTACHMENT_PASS");
    });
  }catch(error){await save("native-trading-failure",{error:String(error),requests,results,errors,turn});throw error;}
  finally{await page.unroute(provider,model);await page.unroute(financePattern,finance);}
}
