import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

/** Reuse the owner's disposable passkey in a genuinely fresh context; never
 * copy cookies or transcript cache. Viewer already explicitly joined through
 * the independent PDF reader in this same installed journey. */
export async function wave120IndependentThreadReader({owner,browser,viewer,boardId,origin,api,committed,attachAudit=()=>{}}){
  const root="assistant/threads",opt={timeout:30000};
  const ids=committed.map(t=>t.thread.threadId).sort();assert.equal(ids.length,3);assert.equal(new Set(ids).size,3);
  const full=id=>origin+"/boards/"+boardId+"/chats/"+id;
  assert.ok(owner.credential);assert.notEqual(viewer.identity.accountId,owner.identity.accountId);
  const context=await browser.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:"block"});
  attachAudit(context,"Wave120 fresh owner");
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
    const list=await api(p,root+"?scope_key="+boardId);assert.equal(list.status,200);assert.deepEqual(list.body.threads.map(t=>t.threadId).sort(),ids);
    const canvas=await api(viewer.page,"canvas?board_id="+boardId);assert.equal(canvas.status,200);assert.equal(canvas.body.role,"viewer");
    const foreignList=await api(viewer.page,root+"?scope_key="+boardId);assert.equal(foreignList.status,200);assert.deepEqual(foreignList.body.threads,[]);
    const perThread=[];
    for(const expected of committed){
      const id=expected.thread.threadId,others=committed.filter(t=>t.thread.threadId!==id);
      await navigateStyled(p,full(id));
      const region=p.getByRole("region",{name:"Board conversation",exact:true});
      await expect(region.getByRole("combobox",{name:"Conversation",exact:true})).toHaveValue(id,opt);
      for(const message of expected.messages)await expect(region.getByRole("log")).toContainText(message.content.markdown,opt);
      for(const other of others)for(const message of other.messages)await expect(region.getByRole("log")).not.toContainText(message.content.markdown);
      const read=await api(p,root+"/read?thread_id="+id);assert.equal(read.status,200);assert.deepEqual(read.body,expected);
      await p.reload({waitUntil:"load"});
      for(const message of expected.messages)await expect(region.getByRole("log")).toContainText(message.content.markdown,opt);
      assert.deepEqual((await api(p,root+"/read?thread_id="+id)).body,expected);
      const denied=await api(viewer.page,root+"/read?thread_id="+id);assert.equal(denied.status,404);assert.equal(denied.body.error,"THREAD_NOT_FOUND");
      await navigateStyled(viewer.page,full(id));
      const foreign=viewer.page.getByRole("region",{name:"Board conversation",exact:true});
      await expect(foreign.getByText("Conversation unavailable",{exact:true})).toBeVisible(opt);
      await expect(foreign.getByRole("log")).toHaveCount(0,opt);
      for(const message of expected.messages)await expect(foreign).not.toContainText(message.content.markdown);
      assert.deepEqual((await api(p,root+"/read?thread_id="+id)).body,expected);
      perThread.push({threadId:id,version:expected.thread.version,ownerReadback:true,ownerReload:true,foreignThreadStatus:denied.status,foreignFullPageDenied:true,messageIds:expected.messages.map(m=>m.id)});
    }
    return {independentPasskeyLogin:true,independentReadback:true,independentReload:true,foreignViewerBoardAccess:true,foreignThreadListEmpty:true,perThread};
  }finally{await context.close()}
}
