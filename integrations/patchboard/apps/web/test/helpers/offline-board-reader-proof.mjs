import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function offlineBoardReaderProof({owner,other,board,origin,api,authorize,connect,success,save,evidence,restartOwner}){
  let page=owner.page,stage="create fixture";
  const opt={timeout:30000},boardTitle="Persistent catalog rehearsal",folder=randomUUID(),root=randomUUID(),nested=randomUUID();
  const rootTitle="Offline reader root note",nestedTitle="Offline reader nested note",folderTitle="Offline reader folder";
  const rootBody="Exact root body retained for offline reading",nestedBody="Exact nested body retained for offline reading";
  const trace=[],client=await connect(await authorize(owner,board,"board:read board:write","Offline reader fixture"));
  const call=async(name,args)=>success(await client.callTool({name,arguments:{board_id:board,...args}}));
  const privateWrite=request=>{
    const url=new URL(request.url());
    if(url.origin===origin&&url.pathname.startsWith("/patchboard-private/api/")&&request.method()!=="GET")trace.push({path:url.pathname,method:request.method()});
  };
  const inspect=target=>target.evaluate(async({board,subjectId,accountId})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const all=store=>new Promise((resolve,reject)=>{const r=db.transaction(store,"readonly").objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const rows=(await all("jazz_board_replicas")).filter(row=>row.boardId===board&&row.subjectId===subjectId&&row.accountId===accountId);
      const drafts=(await all("jazz_note_outbox")).filter(row=>row.boardId===board&&row.accountId===accountId);
      return {rows,drafts};
    }finally{db.close();}
  },{board,subjectId:owner.identity.id,accountId:owner.identity.accountId});
  const readNote=async(target,title,id,body)=>{
    await target.getByRole("button",{name:"Open note "+title,exact:true}).click();
    const article=target.locator('article[data-entity-id="'+id+'"]');
    await expect(article.getByText(body,{exact:true})).toBeVisible(opt);
    await expect(article.getByText("Note ID: "+id,{exact:true})).toBeVisible(opt);
  };
  try{
    await call("create_folder",{id:folder,title:folderTitle,x:400,y:100,parent_id:null});
    await call("write_note",{id:root,title:rootTitle,markdown:rootBody,note_type:"rectangle",x:0,y:0,parent_id:null});
    await call("write_note",{id:nested,title:nestedTitle,markdown:nestedBody,note_type:"sheet",x:0,y:0,parent_id:folder});
    const before=await Promise.all([root,folder,nested].map(id=>call("get_canvas_entity",{entity_id:id})));
    const expected=before.map(row=>({id:row.id,version:row.version,payload:row.payload}));
    assert.equal(before[0].payload.content.markdown,rootBody);assert.equal(before[2].payload.content.markdown,nestedBody);
    assert.equal(before[2].payload.parentId,folder);
    stage="download entire board from nested layer";
    await navigateStyled(page,origin+"/boards/"+board+"?root_id="+folder);
    await expect(page.getByRole("button",{name:"Download for offline use",exact:true})).toBeEnabled(opt);
    await page.getByRole("button",{name:"Download for offline use",exact:true}).click();
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    const persisted=await inspect(page);
    assert.equal(persisted.rows.length,1);assert.deepEqual(persisted.drafts,[]);
    const rows=persisted.rows[0].snapshot.entities;
    for(const entity of expected)assert.deepEqual(rows.find(row=>row.id===entity.id)?.payload,entity.payload);
    assert.equal(rows.length,3);
    stage="failed refresh preserves saved snapshot";
    const pattern="**/patchboard-private/api/canvas?board_id="+board;
    let failedRefresh=0;
    await page.route(pattern,async route=>{if(route.request().method()==="GET"){
      failedRefresh++;await route.fulfill({status:503,json:{error:"offline refresh fixture"}});
    }else await route.continue();});
    await page.getByRole("button",{name:"Refresh offline copy",exact:true}).click();
    await expect(page.getByText("Could not download this board. Try again.",{exact:true})).toBeVisible(opt);
    await expect(page.getByText("Available offline",{exact:true})).toBeVisible(opt);
    assert.ok(failedRefresh>0);
    assert.deepEqual(await inspect(page),persisted);
    await page.unroute(pattern);
    stage="restart same persistent profile with actual SW and offline network";
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),opt).toBe(true);
    await navigateStyled(page,origin+"/offline");
    await expect(page.getByRole("link",{name:boardTitle,exact:true})).toBeVisible(opt);
    page.context().on("request",privateWrite);
    await page.context().setOffline(true);
    page=await restartOwner(true);
    page.context().on("request",privateWrite);
    await page.goto(origin+"/offline",{waitUntil:"domcontentloaded"});
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(false);
    assert.equal(await page.evaluate(async()=>{try{await fetch("/patchboard-private/api/me",{cache:"no-store"});return false}catch{return true}}),true);
    await expect(page.getByRole("link",{name:boardTitle,exact:true})).toBeVisible(opt);
    await page.getByRole("link",{name:boardTitle,exact:true}).click();
    await expect(page).toHaveURL(origin+"/offline/"+board,opt);
    await readNote(page,rootTitle,root,rootBody);
    await page.getByRole("link",{name:"Open folder "+folderTitle,exact:true}).click();
    await expect(page).toHaveURL(new RegExp("/offline/"+board+"\\?root_id="+folder),opt);
    await readNote(page,nestedTitle,nested,nestedBody);
    await expect(page.locator("[contenteditable=true], textarea")).toHaveCount(0,opt);
    await expect(page.getByRole("button",{name:"Send",exact:true})).toHaveCount(0,opt);
    await page.screenshot({path:join(evidence,"offline-board-reader.png"),animations:"disabled"});
    assert.deepEqual(await inspect(page),persisted);
    assert.deepEqual(trace,[]);
    stage="reconnect and verify canonical state";
    if(owner.offlineCdp){await owner.offlineCdp.send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});}
    await page.context().setOffline(false);
    await expect.poll(()=>page.evaluate(()=>navigator.onLine),opt).toBe(true);
    const after=await Promise.all([root,folder,nested].map(id=>call("get_canvas_entity",{entity_id:id})));
    assert.deepEqual(after,before);
    assert.deepEqual(trace,[]);
    page.context().off("request",privateWrite);
    stage="separate account isolation";
    await navigateStyled(other.page,origin+"/offline");
    await expect(other.page.getByText("No downloaded boards for this account.",{exact:true})).toBeVisible(opt);
    await navigateStyled(other.page,origin+"/offline/"+board);
    await expect(other.page.getByText("This board is not available offline.",{exact:true})).toBeVisible(opt);
    await expect(other.page.getByText(rootBody,{exact:true})).toHaveCount(0);
    stage="same profile account switch";
    await navigateStyled(page,origin+"/boards");
    await page.getByRole("button",{name:"Sign out",exact:true}).click();
    await expect(page).toHaveURL(new RegExp("/signin"),opt);
    await navigateStyled(page,origin+"/signup");
    await page.getByRole("button",{name:"Create account with passkey",exact:true}).click();
    await expect(page).toHaveURL(origin+"/boards",opt);
    const newIdentity=(await api(page,"me")).body;
    assert.notEqual(newIdentity.accountId,owner.identity.accountId);
    await navigateStyled(page,origin+"/offline");
    await expect(page.getByText("No downloaded boards for this account.",{exact:true})).toBeVisible(opt);
    await page.context().setOffline(true);
    if(owner.offlineCdp)await owner.offlineCdp.send("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await page.goto(origin+"/offline/"+board,{waitUntil:"domcontentloaded"});
    await expect(page.getByText("This board is not available offline.",{exact:true})).toBeVisible(opt);
    await expect(page.getByText(rootBody,{exact:true})).toHaveCount(0);
    if(owner.offlineCdp)await owner.offlineCdp.send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await page.context().setOffline(false);
    await save("offline-board-reader-result",{boardId:board,folder,root,nested,rootBody,nestedBody,
      versions:expected.map(({id,version})=>({id,version})),wholeSnapshot:true,failedRefreshPreserved:true,offlineRestart:true,
      noPrivateWrites:trace.length===0,noOutboxChange:true,canonicalUnchanged:true,separateAccountNoCopy:true,sameProfileAccountSwitch:true});
    console.log("OFFLINE_BOARD_READER_PASS",board,root,nested);
  }catch(error){await save("offline-board-reader-failure",{stage,error:String(error),trace});throw error;}
  finally{await page.context().setOffline(false).catch(()=>{});await client.close();await save("offline-board-reader-trace",{stage,trace});}
}
