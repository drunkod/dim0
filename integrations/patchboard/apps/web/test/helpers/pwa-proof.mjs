import assert from "node:assert/strict";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function pwaProof({browser,owner,board,origin,api,authorize,connect,success,save,evidence}) {
  const page=owner.page, opt={timeout:30000};
  const metadataPath="/.well-known/oauth-authorization-server/patchboard-auth";
  const expectedMeta=await (await fetch(origin+metadataPath)).json();
  const worker=async p=>{
    await expect.poll(()=>p.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    return p.evaluate(async()=>{
      const reg=await navigator.serviceWorker.ready;
      return {scope:reg.scope,script:reg.active?.scriptURL,state:reg.active?.state};
    });
  };
  await navigateStyled(page,origin+"/boards/"+board);
  const controlled=await worker(page);
  assert.equal(controlled.scope,origin+"/");
  assert.ok(controlled.script.endsWith("/sw.js"));
  assert.equal(controlled.state,"activated");
  const metadata=await page.goto(origin+metadataPath);
  assert.equal(metadata.status(),200);
  assert.match(metadata.headers()["content-type"],/json/);
  assert.deepEqual(JSON.parse(await page.locator("body").innerText()),expectedMeta);
  const me=await page.goto(origin+"/patchboard-private/api/me");
  assert.match(me.headers()["content-type"],/json/);
  assert.equal(JSON.parse(await page.locator("body").innerText()).signedIn,true);
  const client=await connect(await authorize(owner,board,"board:read","PWA controlled OAuth QA"));
  try {
    const read=success(await client.callTool({name:"list_boards",arguments:{}}));
    assert.ok(read.boards.some(b=>b.board_id===board));
  } finally {await client.close();}
  const guest=await browser.newContext({viewport:{width:430,height:840},ignoreHTTPSErrors:true,serviceWorkers:"allow"});
  try {
    const local=await guest.newPage();
    await navigateStyled(local,origin+"/install");
    await expect(local.getByRole("heading",{name:"Install SashAI",exact:true})).toBeVisible(opt);
    await expect(local.getByRole("link",{name:new URL(origin).host,exact:true})).toHaveCount(2,opt);
    await worker(local);
    await navigateStyled(local,origin+"/local");
    const list=local.getByRole("list",{name:"On this device"});
    await list.getByText("New Board",{exact:true}).click();
    await expect(local).toHaveURL(/\/local\/.+/,opt);
    const boardUrl=local.url();
    await expect(local.getByRole("button",{name:"Note",exact:true})).toBeVisible(opt);
    await local.getByRole("button",{name:"Note",exact:true}).click();
    await local.mouse.move(90,330);await local.mouse.down();await local.mouse.move(330,510,{steps:10});await local.mouse.up();
    const editor=local.getByTitle("Double-click to edit",{exact:true});
    await editor.dblclick();
    await local.locator(".ProseMirror[contenteditable=true]").fill("Offline PWA retained note");
    await local.locator(".ProseMirror[contenteditable=true]").press("Escape");
    await expect(local.getByText("Offline PWA retained note",{exact:true})).toBeVisible(opt);
    // Warm only the same-origin static runtime; do not mock SW/API responses.
    await local.evaluate(async()=>{for(const path of ["/mini-app/index.html","/mini-app/theme-bootstrap.js"]){const r=await fetch(path);if(!r.ok)throw Error(path);await r.arrayBuffer();}});
    await expect.poll(()=>local.evaluate(async()=>!!(await (await caches.open("mini-app-runtime")).match("/mini-app/index.html"))),opt).toBe(true);
    await expect.poll(()=>local.evaluate(async()=>!!(await (await caches.open("mini-app-assets")).match("/mini-app/theme-bootstrap.js"))),opt).toBe(true);
    await local.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;await reg.update()});
    const manifest=await local.evaluate(async()=>await (await fetch("/manifest.webmanifest")).json());
    assert.equal(manifest.name,"SashAI");
    assert.equal(manifest.start_url,"/");
    assert.equal(manifest.display,"standalone");
    await guest.setOffline(true);
    await local.reload({waitUntil:"domcontentloaded"});
    await expect(local).toHaveURL(boardUrl,opt);
    await expect(local.getByText("Offline PWA retained note",{exact:true})).toBeVisible(opt);
    await local.screenshot({path:join(evidence,"pwa-offline-local.png"),animations:"disabled"});
    const offline=await local.evaluate(async()=>{
      const mini=await fetch("/mini-app/index.html?theme=matcha&mode=dark");
      const source=await mini.text();
      const bootstrap=await fetch("/mini-app/theme-bootstrap.js");
      const privateResult=await fetch("/patchboard-private/api/me").then(()=>false,()=>true);
      return {runtime:mini.ok&&source.includes("theme-bootstrap.js"),bootstrap:bootstrap.ok,privateNetworkUnavailable:privateResult};
    });
    assert.deepEqual(offline,{runtime:true,bootstrap:true,privateNetworkUnavailable:true});
    await guest.setOffline(false);
    await navigateStyled(local,origin+"/install");
    await expect(local.getByRole("heading",{name:"Install SashAI",exact:true})).toBeVisible(opt);
    assert.equal((await api(local,"me")).body.signedIn,false);
    await save("pwa-proof-result",{controller:controlled,oauthMetadataExact:true,realConsentAndMcp:true,guestInstall:true,localOfflineReload:true,miniAppCache:true,privateApiNotCached:true,updateCheck:true,manifestName:manifest.name});
    console.log("PWA_PROOF_PASS");
  } finally {await guest.close();}
}
