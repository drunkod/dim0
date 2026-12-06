import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {series} from "../../../server/test/helpers/wave110-finance-fixture.mjs";

// Actual native composer, actual private finance route, synthetic upstream
// responses only in the dedicated test backend. Quotes are never persisted.
export async function wave110TradingProof({owner,browser,foreign,board,origin,api,save,evidence,auditContext=()=>{}}){
  const page=owner.page,opt={timeout:30000},url=origin+"/boards/"+board,root="assistant/threads";
  const provider="https://api.openai.com/v1/chat/completions";
  const symbols=["AAPL","MSFT"],answers=["Wave110 existing trading attachment","Wave110 fresh trading attachment"];
  const requests=[],results=[],errors=[];
  let turn=0,independent;
  const financePattern="/patchboard-private/api/finance/trading";
  const capture=p=>p.on("request",r=>{
    const u=new URL(r.url());if(u.origin===origin&&u.pathname===financePattern)requests.push({symbol:u.searchParams.get("symbol"),range:u.searchParams.get("range")});
  });
  const model=async route=>{
    try{
      const body=route.request().postDataJSON();
      if(await fulfillContextSummary(route,body))return;
      if(!body.tools?.length){await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Trading fixture board"},finish_reason:"stop"}]}});return}
      assert.ok(body.tools.some(tool=>tool.function.name==="display_stock_widget"));
      const n=turn++,i=Math.floor(n/2);assert.ok(i<2);
      let delta;
      if(n%2===0)delta={tool_calls:[{index:0,id:"wave110-trading-"+i,type:"function",function:{name:"display_stock_widget",arguments:JSON.stringify({symbol:symbols[i]})}}]};
      else{
        const result=JSON.parse(body.messages.at(-1).content);
        assert.deepEqual(result,{type:"display_stock_widget",symbol:symbols[i]});results.push(result);
        delta={content:answers[i]};
      }
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    }catch(error){errors.push(String(error));await route.abort("failed").catch(()=>{})}
  };
  const chat=async()=>{const picker=page.getByRole("combobox",{name:"Conversation",exact:true});
    if(!await picker.isVisible())await page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
    await expect(picker).toBeEnabled(opt);return picker;
  };
  const attachment=(p,symbol)=>p.getByRole("region",{name:"Trading attachment",exact:true}).filter({has:p.getByRole("button",{name:"Trading attachment · "+symbol,exact:true})});
  const toggle=(p,symbol)=>attachment(p,symbol).getByRole("button",{name:"Trading attachment · "+symbol,exact:true});
  const read=async(p,id)=>{const r=await api(p,root+"/read?thread_id="+id);assert.equal(r.status,200);return r.body};
  const descriptors=record=>record.messages.flatMap(m=>m.properties.reasoning?.reasoning??[])
    .filter(step=>step.type==="tool_call"&&step.name==="display_stock_widget"&&step.state==="completed")
    .map(step=>typeof step.output==="string"?JSON.parse(step.output):step.output);
  const quote=async(p,symbol,range,action)=>{
    const seen=p.waitForResponse(r=>{const u=new URL(r.url());return u.origin===origin&&u.pathname===financePattern&&u.searchParams.get("symbol")===symbol&&u.searchParams.get("range")===range});
    await action();const response=await seen;
    const card=attachment(p,symbol);
    if(symbol==="MSFT"&&range==="5d"){
      assert.equal(response.status(),502);assert.deepEqual(await response.json(),{error:"Trading provider request failed"});
      await expect(card.getByRole("alert")).toContainText("Trading provider request failed",opt);
      await expect(card.locator(".recharts-area-curve")).toHaveCount(0,opt);
      return;
    }
    assert.equal(response.status(),200);
    const {price,times,values}=series(symbol,range),value=(await response.json()).trading_data;
    assert.deepEqual(value.points,times.map((t,i)=>({t,v:values[i]})));
    assert.equal(value.snapshot.price,price);assert.equal(value.snapshot.ticker,symbol);
    for(const [label,number] of [["Open",values[0]],["High",Math.max(...values)],["Low",Math.min(...values)],["Prev close",values[0]]]){
      const cell=card.getByText(label,{exact:true}).locator("..");
      await expect(cell.getByText(number.toFixed(2),{exact:true})).toBeVisible(opt);
    }
    await expect(card).toContainText(price.toFixed(2),opt);
    await expect(card.locator(".recharts-area-curve")).toBeVisible(opt);
    await expect(card.locator(".recharts-area-curve")).toHaveAttribute("d",/^M.+/,opt);
    return value;
  };
  const send=async(i)=>{
    await page.getByLabel("Ask this board").fill("Wave110 attach chart for "+symbols[i]);
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText(answers[i],opt);
    await expect(toggle(page,symbols[i])).toBeVisible(opt);
  };
  try{
    capture(page);await page.route(provider,model);
    await navigateStyled(page,url);
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByLabel("Remember provider keys on this device").check();
    await page.getByRole("button",{name:"Done",exact:true}).click();
    await chat();await send(0);
    const picker=await chat();const id=await picker.inputValue();assert.ok(id);
    await expect.poll(async()=> (await read(page,id)).thread.version,opt).toBe(4);
    await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
    const first=await read(page,id);
    assert.deepEqual(first.messages.map(m=>[m.role,m.content.markdown]),[["user","Wave110 attach chart for AAPL"],["assistant",answers[0]]]);
    assert.deepEqual(descriptors(first),[{type:"display_stock_widget",symbol:"AAPL"}]);
    assert.equal(requests.length,0);
    await navigateStyled(page,url);await chat();await expect(picker).toHaveValue(id,opt);
    await expect(toggle(page,"AAPL")).toHaveAttribute("aria-expanded","false",opt);
    assert.equal(requests.length,0);
    const day=await quote(page,"AAPL","1d",()=>toggle(page,"AAPL").click());
    const week=await quote(page,"AAPL","5d",()=>attachment(page,"AAPL").getByRole("button",{name:"5D",exact:true}).click());
    assert.notDeepEqual(day.points,week.points);
    assert.deepEqual(await read(page,id),first); // range is transient, not Jazz data
    await send(1);
    await expect.poll(async()=> (await read(page,id)).thread.version,opt).toBe(7);
    await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
    const committed=await read(page,id);
    assert.deepEqual(committed.messages.map(m=>[m.role,m.content.markdown]),[["user","Wave110 attach chart for AAPL"],["assistant",answers[0]],["user","Wave110 attach chart for MSFT"],["assistant",answers[1]]]);
    assert.deepEqual(descriptors(committed),symbols.map(symbol=>({type:"display_stock_widget",symbol})));
    assert.deepEqual(committed.messages.slice(0,2),first.messages);
    await quote(page,"MSFT","1d",()=>toggle(page,"MSFT").click());
    await quote(page,"MSFT","5d",()=>attachment(page,"MSFT").getByRole("button",{name:"5D",exact:true}).click());
    assert.deepEqual(await read(page,id),committed);
    assert.equal(turn,4);assert.deepEqual(errors,[]);
    const prior=requests.length;
    await navigateStyled(page,url);await chat();
    for(const symbol of symbols)await expect(toggle(page,symbol)).toHaveAttribute("aria-expanded","false",opt);
    assert.equal(requests.length,prior);
    await quote(page,"AAPL","1d",()=>toggle(page,"AAPL").click());
    assert.deepEqual(await read(page,id),committed);
    // Independent context using the same account's disposable passkey, not a
    // board Viewer (private chat is account-scoped). Foreign Viewer remains denied.
    assert.ok(owner.credential);
    independent=await browser.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:"block"});
    auditContext(independent,"Wave110 independent trading reader");
    await independent.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});
    const p=await independent.newPage(),cdp=await independent.newCDPSession(p);
    capture(p);
    await cdp.send("WebAuthn.enable");
    const auth=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    await cdp.send("WebAuthn.addCredential",{...auth,credential:owner.credential});
    await navigateStyled(p,origin+"/signin");
    await p.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(p).toHaveURL(origin+"/boards",opt);
    const me=await api(p,"me");assert.equal(me.status,200);assert.equal(me.body.id,owner.identity.id);assert.equal(me.body.accountId,owner.identity.accountId);
    await navigateStyled(p,url+"/chats/"+id);
    assert.deepEqual(await read(p,id),committed);
    for(const symbol of symbols)await expect(toggle(p,symbol)).toHaveAttribute("aria-expanded","false",opt);
    await quote(p,"AAPL","1d",()=>toggle(p,"AAPL").click());
    await quote(p,"AAPL","5d",()=>attachment(p,"AAPL").getByRole("button",{name:"5D",exact:true}).click());
    await quote(p,"MSFT","1d",()=>toggle(p,"MSFT").click());
    assert.deepEqual(await read(p,id),committed);
    await p.screenshot({path:join(evidence,"diagnostics","wave110-independent-trading.png"),animations:"disabled"});
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    const joined=await api(foreign.page,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});assert.equal(joined.status,200);
    assert.equal((await api(foreign.page,"canvas?board_id="+board)).body.role,"viewer");
    const denied=await api(foreign.page,root+"/read?thread_id="+id);assert.equal(denied.status,404);
    await navigateStyled(foreign.page,url+"/chats/"+id);
    await expect(foreign.page.getByText("Conversation unavailable",{exact:true})).toBeVisible(opt);
    await expect(foreign.page.getByRole("region",{name:"Trading attachment",exact:true})).toHaveCount(0,opt);
    await save("wave110-trading-result",{controlledUpstream:true,actualFinanceRoute:true,liveProvider:false,existingPersistedAttachment:true,newAttachment:true,requests,results,exactSeries:true,rangeChanged:true,reloadResetToDefault:true,collapsedNoRequest:true,independentPasskeyReadback:true,foreignViewerStatus:denied.status,threadId:id,threadVersion:committed.thread.version,descriptorSettings:descriptors(committed),noQuoteOrRangePersistence:true});
    console.log("WAVE110_TRADING_PASS");
  }finally{await independent?.close().catch(()=>{});await page.unroute(provider,model).catch(()=>{})}
}
