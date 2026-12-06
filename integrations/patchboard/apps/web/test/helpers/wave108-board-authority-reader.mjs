import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";

// Same disposable account via fresh browser context/passkey sign-in (no
// copied cookies, auth storage, or credential output). Foreign board Viewer
// must still not receive the owner's private thread, even with board access.
export async function readBoardAuthorityIndependently({owner,browser,foreign,board,origin,api,expected,sentinel,evidence,opt}){
  const root="assistant/threads",id=expected.thread.threadId,full=origin+"/boards/"+board+"/chats/"+id;
  assert.ok(owner.credential);assert.ok(foreign.identity.accountId!==owner.identity.accountId);
  const context=await browser.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:"block"});
  try{
    await context.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort()});
    const p=await context.newPage(),cdp=await context.newCDPSession(p);
    await cdp.send("WebAuthn.enable");
    const auth=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    await cdp.send("WebAuthn.addCredential",{...auth,credential:owner.credential});
    await navigateStyled(p,origin+"/signin");
    await p.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(p).toHaveURL(origin+"/boards",opt);
    const me=await api(p,"me");assert.equal(me.status,200);assert.equal(me.body.id,owner.identity.id);assert.equal(me.body.accountId,owner.identity.accountId);
    await navigateStyled(p,full);
    const region=p.getByRole("region",{name:"Board conversation",exact:true});
    await expect(region.getByRole("combobox",{name:"Conversation",exact:true})).toHaveValue(id,opt);
    for(const message of expected.messages)await expect(region.getByRole("log")).toContainText(message.content.markdown,opt);
    await expect(region.getByRole("log")).not.toContainText(sentinel);
    const read=await api(p,root+"/read?thread_id="+id);assert.equal(read.status,200);assert.deepEqual(read.body,expected);
    const listed=await api(p,root+"?scope_key="+board);assert.equal(listed.status,200);assert.deepEqual(listed.body.threads.map(t=>t.threadId),[id]);
    await p.reload({waitUntil:"load"});
    await expect(region.getByRole("log")).toContainText(expected.messages[1].content.markdown,opt);
    assert.deepEqual((await api(p,root+"/read?thread_id="+id)).body,expected);
    await p.screenshot({path:join(evidence,"diagnostics/wave108-independent-board-chat.png"),animations:"disabled"});
    const issued=await api(owner.page,"invite",{board_id:board,role:"viewer"});assert.equal(issued.status,201);
    const token=new URL(issued.body.invite_url).searchParams.get("invite");assert.ok(token);
    const joined=await api(foreign.page,"join",{board_id:board,token});assert.equal(joined.status,200);
    const canvas=await api(foreign.page,"canvas?board_id="+board);assert.equal(canvas.status,200);assert.equal(canvas.body.role,"viewer");
    const denied=await api(foreign.page,root+"/read?thread_id="+id);assert.equal(denied.status,404);
    assert.equal(denied.body.error,"THREAD_NOT_FOUND");
    const foreignList=await api(foreign.page,root+"?scope_key="+board);assert.equal(foreignList.status,200);assert.deepEqual(foreignList.body.threads,[]);
    await navigateStyled(foreign.page,full);
    const other=foreign.page.getByRole("region",{name:"Board conversation",exact:true});
    await expect(other.getByText("Conversation unavailable",{exact:true})).toBeVisible(opt);
    await expect(other.getByRole("log")).toHaveCount(0,opt);
    for(const message of expected.messages)await expect(other).not.toContainText(message.content.markdown);
    assert.deepEqual((await api(p,root+"/read?thread_id="+id)).body,expected);
    return {independentPasskeyLogin:true,independentReadback:true,independentReload:true,foreignViewerBoardAccess:true,foreignThreadStatus:denied.status,foreignThreadListEmpty:true,foreignFullPageDenied:true};
  }finally{await context.close()}
}
