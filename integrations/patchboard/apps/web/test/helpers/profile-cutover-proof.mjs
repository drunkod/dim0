import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function profileCutoverProof({owner,viewer,board,origin,api,authorize,connect,save}){
  const op=owner.page,vp=viewer.page,opt={timeout:30000};
  const profile=async page=>{const r=await api(page,"account/profile");assert.equal(r.status,200);return r.body;};
  await navigateStyled(op,origin+"/settings");
  const ownerBefore=await profile(op),viewerBefore=await profile(vp);
  assert.equal(ownerBefore.locale,"en");assert.equal(viewerBefore.locale,"en");
  const changed=await op.evaluate(async()=>{
    const url="/patchboard-private/api/account/preferences";
    const previous=await fetch(url).then(r=>r.json());
    const body=JSON.stringify({locale:"ru",expected_version:previous.version,request_id:crypto.randomUUID()});
    const write=async()=>{const r=await fetch(url,{method:"PATCH",headers:{"Content-Type":"application/json"},body});return {status:r.status,body:await r.json()};};
    const result=await write(),retry=await write();
    return {result,retry};
  });
  assert.equal(changed.result.status,200);assert.equal(changed.retry.status,200);
  assert.equal(changed.result.body.locale,"ru");
  assert.equal(changed.retry.body.version,changed.result.body.version);
  await navigateStyled(op,origin+"/settings");
  await expect(op.locator("html")).toHaveAttribute("lang","ru",opt);
  await expect(op.getByLabel("Предпочитаемый язык (BCP 47)")).toHaveValue("ru",opt);
  assert.equal((await profile(op)).locale,"ru");
  const invite=await api(op,"invite",{board_id:board,role:"viewer"});
  assert.equal(invite.status,201);
  const joined=await api(vp,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});
  assert.equal(joined.status,200);
  const russian=await connect(await authorize(owner,board,"board:read","Russian profile consent","ru"));
  const english=await connect(await authorize(viewer,board,"board:read","Independent English profile consent","en"));
  try{
    assert.equal((await profile(op)).locale,"ru");
    assert.equal((await profile(vp)).locale,"en");
    await navigateStyled(vp,origin+"/settings");
    await expect(vp.locator("html")).toHaveAttribute("lang","en",opt);
    await save("profile-cutover-result",{freshAccounts:true,replay:true,version:changed.result.body.version,ownerRussian:true,viewerEnglish:true,reload:true,independentOAuthConsent:true});
    console.log("PROFILE_CUTOVER_PASS");
  }finally{await russian.close();await english.close();}
}
