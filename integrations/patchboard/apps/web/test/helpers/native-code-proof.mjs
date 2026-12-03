import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

/** Actual native composer and session boundary. Model and execution responses
 * are controlled; this never calls the live Daytona provider. */
export async function nativeCodeProof({owner,board,origin,api,save,evidence,diagnostics}){
  const page=owner.page,opt={timeout:30000},provider="https://api.openai.com/v1/chat/completions";
  const capsPattern="**/patchboard-private/api/assistant-code/capabilities?*";
  const runPattern="**/patchboard-private/api/assistant-code/run?*";
  const scope=account=>"board_id="+board+"&expected_account_id="+account;
  const boardUrl=origin+"/boards/"+board,account=owner.identity.accountId;
  const requests=[],results=[],errors=[];
  const syntheticKey="synthetic-daytona-fixture-key",args={code:"print(2+2)",language:"python"};
  let configured=false,phase="denied",round=0;
  const guard=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));console.error(error);await route.abort().catch(()=>{});}};
  const checkScope=route=>{
    const params=new URL(route.request().url()).searchParams;
    assert.equal(params.get("board_id"),board);assert.equal(params.get("expected_account_id"),account);
  };
  const caps=guard(async route=>{checkScope(route);await route.fulfill({json:{managed:configured,byok:configured}});});
  const execution=guard(async route=>{
    checkScope(route);
    const request=route.request(),key=await request.headerValue("x-provider-key");
    assert.equal(request.method(),"POST");assert.deepEqual(request.postDataJSON(),args);
    assert.ok(key===null||key===syntheticKey);
    requests.push({phase,byok:key!==null});
    assert.notEqual(phase,"denied");
    if(phase==="fallback"&&key===null){await route.fulfill({status:429,json:{error:"QUOTA"}});return;}
    if(phase==="timeout"){await route.fulfill({json:{status:"timeout",stdout:"",stderr:"Code execution exceeded its time limit",duration_ms:60000}});return;}
    assert.equal(key,phase==="fallback"?syntheticKey:null);
    await route.fulfill({json:{status:"success",stdout:"4\n",stderr:"",duration_ms:1}});
  });
  const answers={denied:"Code permission declined.",success:"Calculation completed.",timeout:"Calculation timed out.",fallback:"Fallback calculation completed."};
  const model=guard(async route=>{
    const body=route.request().postDataJSON();
    if(await fulfillContextSummary(route,body))return;
    if(!body.tools?.length){await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Code fixture board"},finish_reason:"stop"}]}});return;}
    assert.ok(body.tools.some(tool=>tool.function.name==="code_interpreter"));
    assert.ok(!JSON.stringify(body.messages).includes(syntheticKey));
    let delta;
    if(round++===0)delta={tool_calls:[{index:0,id:"code-"+phase,type:"function",function:{name:"code_interpreter",arguments:JSON.stringify(args)}}]};
    else if(round===2){
      const result=JSON.parse(body.messages.at(-1).content);
      results.push({phase,result});
      if(phase==="denied"){assert.ok(result.error);assert.equal(requests.length,0);}
      else if(phase==="timeout")assert.match(result.error,/time limit/i);
      else{assert.equal(result.ok,true);assert.equal(result.stdout,"4\n");}
      delta={content:answers[phase]};
    }else throw new Error("Unexpected code fixture round "+round);
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  });
  const settings=()=>page.getByRole("button",{name:"Model settings",exact:true}).click();
  const codeSettings=()=>page.getByRole("button",{name:"Code interpreter",exact:true}).click();
  const enable=()=>page.getByLabel("Enable code interpreter",{exact:true});
  const done=()=>page.getByRole("button",{name:"Done",exact:true}).click();
  const log=()=>page.getByRole("log");
  const full=async()=>{
    const button=page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true});
    await expect(button.or(log()).first()).toBeVisible(opt);
    if(await button.isVisible())await button.click();
    await expect(log()).toBeVisible(opt);
  };
  const dialog=()=>page.getByRole("alertdialog",{name:"Allow the assistant to run this code?"});
  const turn=async(next,decision,expectedBefore)=>{
    phase=next;round=0;
    await page.getByLabel("Ask this board").fill("Run the fixture calculation: "+phase);
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(dialog()).toBeVisible(opt);
    await expect(dialog()).toContainText(args.code);
    assert.equal(requests.length,expectedBefore);
    await dialog().getByRole("button",{name:decision,exact:true}).click();
    await expect(log()).toContainText(answers[phase],opt);
    await expect(page.getByRole("button",{name:"Send",exact:true})).toBeDisabled(opt);
    assert.equal(round,2);
  };
  try{
    await navigateStyled(page,boardUrl);
    const realCaps=await api(page,"assistant-code/capabilities?"+scope(account));
    assert.equal(realCaps.status,200);
    assert.equal(typeof realCaps.body.managed,"boolean");assert.equal(typeof realCaps.body.byok,"boolean");
    const wrong=await api(page,"assistant-code/capabilities?"+scope(randomUUID()));
    assert.equal(wrong.status,403);
    const wrongRun=await api(page,"assistant-code/run?"+scope(randomUUID()),args);
    assert.equal(wrongRun.status,403);
    if(!realCaps.body.managed&&!realCaps.body.byok){
      const unavailable=await api(page,"assistant-code/run?"+scope(account),args);
      assert.equal(unavailable.status,503);
    }
    await page.route(capsPattern,caps);await page.route(runPattern,execution);await page.route(provider,model);
    await diagnostics.step(page,"Interpreter unavailable without provider configuration",null,async()=>{
      await navigateStyled(page,boardUrl);await settings();await codeSettings();
      await expect(enable()).toBeDisabled(opt);
      await expect(page.getByText("Code interpreter provider is not configured.",{exact:true})).toBeVisible(opt);
      await done();
    });
    configured=true;
    await diagnostics.step(page,"Native code consent, timeout and quota fallback",null,async()=>{
      await navigateStyled(page,boardUrl);await settings();
      await page.getByRole("button",{name:"Model providers",exact:true}).click();
      await page.getByLabel("Model ID",{exact:true}).fill("code-fixture");
      await page.getByLabel("Provider API key").fill("synthetic-model-fixture-key");
      await page.getByLabel("Remember provider keys on this device").check();
      await codeSettings();await expect(enable()).toBeEnabled(opt);await enable().check();
      await page.getByLabel("Daytona API key",{exact:true}).fill(syntheticKey);
      await page.getByLabel("Remember Daytona key on this device",{exact:true}).check();
      await expect(page.getByLabel("Always allow running code",{exact:true})).not.toBeChecked();
      await done();await full();
      await turn("denied","Don't allow",0);
      assert.equal(requests.length,0);
      await turn("success","Allow once",0);
      assert.equal(requests.length,1);
      const details=log().locator("details").filter({hasText:"code_interpreter:"}).last();
      await details.locator("summary").click();await expect(details).toContainText('"stdout":"4');
      await turn("timeout","Allow once",1);
      assert.equal(requests.length,2);
      await turn("fallback","Allow once",2);
      assert.deepEqual(requests,[{phase:"success",byok:false},{phase:"timeout",byok:false},{phase:"fallback",byok:false},{phase:"fallback",byok:true}]);
      assert.deepEqual(errors,[]);
      await page.screenshot({path:join(evidence,"diagnostics","native-code-result.png"),animations:"disabled"});
      await navigateStyled(page,boardUrl);await full();
      await expect(log()).toContainText(answers.fallback,opt);
      await expect(log()).toContainText(answers.timeout,opt);
      await settings();await codeSettings();
      await expect(page.getByLabel("Daytona API key",{exact:true})).toHaveValue(syntheticKey);
      await page.getByRole("button",{name:"Forget Daytona key",exact:true}).click();
      await expect(page.getByLabel("Daytona API key",{exact:true})).toHaveValue("");
      await done();
      await save("native-code-result",{passed:true,controlledService:true,liveProvider:false,realSession:true,accountFence:true,unconfiguredService:!realCaps.body.managed&&!realCaps.body.byok,requests,results,reload:true,forgotKey:true});
      console.log("NATIVE_CODE_PASS");
    });
  }catch(error){await save("native-code-failure",{error:String(error),requests,results,errors,phase,round});throw error;}
  finally{await page.unroute(capsPattern,caps);await page.unroute(runPattern,execution);await page.unroute(provider,model);}
}
