import assert from "node:assert/strict";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

/** Exercise the real composer and consent gate; only the service boundary and LLM are scripted. */
export async function nativePreviewProof({owner,board,origin,save,evidence,diagnostics}){
  const page=owner.page, opt={timeout:30000};
  const provider="https://api.openai.com/v1/chat/completions";
  const capsPattern="**/patchboard-private/api/assistant-web/capabilities";
  const previewPattern="**/patchboard-private/api/assistant-web/preview";
  const url="https://example.com/fixture", fixture={url,title:"Preview fixture title",description:"Fixture description"};
  const requests=[],results=[],errors=[];
  let configured=false,turn=0;
  const guard=fn=>async route=>{try{await fn(route)}catch(error){errors.push(String(error));console.error(error);await route.abort().catch(()=>{});}};
  const caps=guard(async route=>route.fulfill({json:{search:[],fetch:false,preview:configured}}));
  const preview=guard(async route=>{
    requests.push({method:route.request().method(),body:route.request().postDataJSON()});
    assert.deepEqual(requests.at(-1),{method:"POST",body:{url}});
    await route.fulfill({json:fixture});
  });
  const model=guard(async route=>{
    const body=route.request().postDataJSON();
    if(await fulfillContextSummary(route,body))return;
    if(!body.tools?.length){await route.fulfill({json:{choices:[{message:{role:"assistant",content:"Preview fixture board"},finish_reason:"stop"}]}});return;}
    assert.ok(body.tools.some(tool=>tool.function.name==="preview_link"));
    const index=turn++;
    let delta;
    if(index===0||index===2)delta={tool_calls:[{index:0,id:"preview-"+index,type:"function",function:{name:"preview_link",arguments:JSON.stringify({url})}}]};
    else if(index===1||index===3){
      const result=JSON.parse(body.messages.at(-1).content);
      results.push(result);
      if(index===1){assert.ok(result.error,JSON.stringify(result));assert.equal(requests.length,0);delta={content:"Preview permission declined."};}
      else{assert.deepEqual(result,fixture);assert.equal(requests.length,1);delta={content:"Preview approval complete."};}
    }else throw new Error("Unexpected preview model turn "+index);
    await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  });
  const settings=()=>page.getByRole("button",{name:"Model settings",exact:true}).click();
  const searchSettings=()=>page.getByRole("button",{name:"Web search",exact:true}).click();
  const enable=()=>page.getByLabel("Enable URL previews",{exact:true});
  const done=()=>page.getByRole("button",{name:"Done",exact:true}).click();
  const log=()=>page.getByRole("log");
  const submit=async text=>{
    await page.getByLabel("Ask this board").fill(text);
    await page.getByRole("button",{name:"Send",exact:true}).click();
  };
  const dialog=()=>page.getByRole("alertdialog",{name:"Allow the assistant to preview a web page?"});
  try{
    await page.route(capsPattern,caps);await page.route(previewPattern,preview);await page.route(provider,model);
    await diagnostics.step(page,"URL preview unavailable without configured capability",null,async()=>{
      await navigateStyled(page,origin+"/boards/"+board);
      await settings();
      await searchSettings();
      await expect(enable()).toBeDisabled(opt);
      await expect(page.getByText("URL preview provider is not configured.",{exact:true})).toBeVisible(opt);
      await done();
    });
    configured=true;
    await diagnostics.step(page,"URL preview deny then approve in native chat",null,async()=>{
      await navigateStyled(page,origin+"/boards/"+board);
      await settings();
      await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
      await page.getByLabel("Provider API key").fill("synthetic-test-key");
      await page.getByLabel("Remember provider keys on this device").check();
      await searchSettings();
      await expect(enable()).toBeEnabled(opt);
      await enable().check();await done();
      await page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
      await submit("Preview the fixture URL but ask my permission first");
      await expect(dialog()).toBeVisible(opt);
      await expect(dialog()).toContainText(url);
      assert.equal(requests.length,0);
      await dialog().getByRole("button",{name:"Don't allow",exact:true}).click();
      await expect(log()).toContainText("Preview permission declined.",opt);
      assert.equal(requests.length,0);
      await submit("Please ask again to preview the same URL");
      await expect(dialog()).toBeVisible(opt);
      await expect(dialog()).toContainText(url);
      assert.equal(requests.length,0);
      await dialog().getByRole("button",{name:"Allow once",exact:true}).click();
      await expect(log()).toContainText("Preview approval complete.",opt);
      const details=log().locator("details").filter({hasText:"preview_link:"}).last();
      await details.locator("summary").click();
      await expect(details).toContainText(fixture.title);
      await expect(details).toContainText(fixture.url);
      assert.equal(requests.length,1);assert.equal(turn,4);assert.deepEqual(errors,[]);
      await page.screenshot({path:join(evidence,"diagnostics","native-preview-result.png"),animations:"disabled"});
      await save("native-preview-result",{passed:true,controlledService:true,liveProvider:false,deniedRequests:0,requests,results});
      console.log("NATIVE_PREVIEW_PASS");
    });
  }catch(error){await save("native-preview-failure",{error:String(error),requests,results,errors,turn});throw error;}
  finally{await page.unroute(capsPattern,caps);await page.unroute(previewPattern,preview);await page.unroute(provider,model);}
}
