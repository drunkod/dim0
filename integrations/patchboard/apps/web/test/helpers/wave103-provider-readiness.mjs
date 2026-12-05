import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

// Readiness only. The disposable fixture blocks external network by design;
// never copy credentials, modify provider config or manufacture live inference.
export async function wave103ProviderReadiness({owner,board,origin,save}){
  const page=owner.page,opt={timeout:30000};
  await navigateStyled(page,origin+"/boards/"+board);
  await page.getByRole("button",{name:"Model settings",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Model settings"});
  await expect(dialog.getByRole("heading",{name:"Model providers",exact:true})).toBeVisible(opt);
  const routing=dialog.getByRole("combobox",{name:"Model routing",exact:true});
  const managedOptions=await routing.count()?await routing.locator("option").evaluateAll(options=>options.filter(o=>!!o.value&&!o.disabled).length):0;
  const managedSelected=await routing.count()?await routing.evaluate(e=>!!e.value):false;
  const provider=dialog.getByRole("combobox",{name:"Provider",exact:true});
  const result={managedOptions,managedSelected,openai:{modelPresent:false,keyPresent:false},openrouter:{modelPresent:false,keyPresent:false},
    externalNetworkRestricted:true,liveInference:false};
  if(!managedSelected){
    await expect(provider).toBeEnabled(opt);
    const previous=await provider.inputValue();
    for(const name of ["openai","openrouter"]){
      await provider.selectOption(name);
      await expect(provider).toHaveValue(name,opt);
      const key=dialog.getByLabel("Provider API key",{exact:true}),model=dialog.getByLabel("Model ID",{exact:true});
      await expect(key).toBeVisible(opt);await expect(model).toBeVisible(opt);
      result[name]={modelPresent:await model.evaluate(e=>!!e.value.trim()),keyPresent:await key.evaluate(e=>!!e.value.trim())};
    }
    await provider.selectOption(previous);
  }
  result.configured=managedSelected&&managedOptions>0||Object.values([result.openai,result.openrouter]).some(p=>p.modelPresent&&p.keyPresent);
  result.managedUnavailable=managedOptions===0;
  if(result.managedUnavailable)await expect(dialog.getByText("Managed models are not available for Jazz accounts yet.",{exact:true})).toBeVisible(opt);
  await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0,opt);
  result.status=result.configured||managedOptions>0?"available-requires-authorized-live-run":"blocked-no-configured-provider";
  await save("diagnostics/wave103-provider-readiness",result);
  console.log("WAVE103_PROVIDER_READINESS",JSON.stringify(result));
  // Do not continue a live call in the loopback-only browser fixture.
  assert.equal(result.status,"blocked-no-configured-provider","A provider is available; run the separate authorized live acceptance.");
}
