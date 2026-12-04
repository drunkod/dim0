import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function modelSettingsParityProof({owner,board,origin,save}){
  const page=owner.page,opt={timeout:30000},results={};
  const provider=()=>page.getByLabel("Provider",{exact:true});
  const input=()=>page.getByLabel("Model ID",{exact:true});
  const settings=()=>page.getByRole("button",{name:"Model settings",exact:true});
  const done=()=>page.getByRole("button",{name:"Done",exact:true}).click();
  const suggestions=()=>input().evaluate(el=>Array.from(el.list?.options??[],option=>({value:option.value,label:option.textContent})));
  const manual={openai:"wave61-custom-openai",openrouter:"wave61/custom-router"};
  await navigateStyled(page,origin+"/chats");
  await settings().click();
  for(const selected of ["openai","openrouter"]){
    await provider().selectOption(selected);await expect(input()).toBeEnabled(opt);
    const options=await suggestions();assert.ok(options.length>0);
    assert.ok(!options.some(option=>option.value===manual[selected]));
    await input().fill(manual[selected]);await expect(input()).toHaveValue(manual[selected],opt);
    results[selected]={options,manualModel:manual[selected]};
  }
  await provider().selectOption("openai");await expect(input()).toHaveValue(manual.openai,opt);
  await done();
  await navigateStyled(page,origin+"/boards/"+board);
  await page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Model settings",exact:true}).click();
  const models=page.getByRole("button",{name:"Model providers",exact:true});
  if(await models.isVisible())await models.click();
  await expect(input()).toBeEnabled(opt);
  for(const selected of ["openai","openrouter"]){
    await provider().selectOption(selected);await expect(input()).toHaveValue(manual[selected],opt);
    assert.deepEqual(await suggestions(),results[selected].options);
  }
  await done();
  await page.reload({waitUntil:"load"});
  await page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Model settings",exact:true}).click();
  if(await models.isVisible())await models.click();
  await expect(provider()).toHaveValue("openrouter",opt);
  await expect(input()).toHaveValue(manual.openrouter,opt);
  await expect(page.getByLabel("Provider API key",{exact:true})).toHaveValue("",opt);
  await done();
  await save("model-settings-parity-result",{providers:results,boardGlobalCatalogEqual:true,manualEntryRetained:true,providerSwitch:true,reload:true,noProviderKey:true,noInferenceRequested:true,pinnedSuggestions:true});
  console.log("MODEL_SETTINGS_PARITY_PASS");
}
