import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {observePrivateBoard,verifyPrivateWrite} from "./wave52-visibility-proof.mjs";

export async function wave53VisibilityProof({owner,editor,viewer,outsider,origin,api,authorize,connect,success,save}){
  const op=owner.page,created=await api(op,"boards",{title:"Wave53 public fixture"});
  assert.equal(created.status,201);const board=created.body.board_id;
  const get=(page)=>api(page,"boards/"+board+"/visibility");
  const set=(page,visibility,expected_version)=>page.evaluate(async({board,visibility,expected_version})=>{
    const response=await fetch("/patchboard-private/api/boards/"+board+"/visibility",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({visibility,expected_version}),credentials:"include",cache:"no-store"});
    return {status:response.status,body:await response.json()};
  },{board,visibility,expected_version});
  const join=async(account,role)=>{
    const invite=await api(op,"invite",{board_id:board,role});assert.equal(invite.status,201);
    const link=new URL(invite.body.invite_url);
    const token=new URLSearchParams(link.hash.slice(1)).get("invite")??link.searchParams.get("invite");
    assert.ok(token);
    assert.equal((await api(account.page,"join",{board_id:board,token})).status,200);
  };
  await join(editor,"editor");await join(viewer,"viewer");
  const note=randomUUID(),body="PUBLIC_VISIBILITY_"+randomUUID(),anchor=randomUUID();
  // Make Fit board enter the low-zoom disclosure range deterministically.
  // Both are real persisted ordinary notes, not injected DOM fixtures.
  const seedNote=async(id,title,markdown,x)=>api(op,"canvas/create",{board_id:board,kind:"node",payload:{id,graphUid:board,type:"note",version:1,label:{markdown:title},content:{markdown},style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x,y:0}},nodeSize:{type:"size",size:{width:320,height:240}},nodeZIndex:{type:"number",number:0}}}});
  assert.equal((await seedNote(note,"Public fixture note",body,-2400)).status,201);
  assert.equal((await seedNote(anchor,"Public fixture overview anchor","Disposable overview anchor",2400)).status,201);
  const beforeMembers=(await api(op,"members?board_id="+board)).body.members;
  const other=await api(outsider.page,"boards",{title:"Independent MCP grant"});
  assert.equal(other.status,201);
  const client=await connect(await authorize(outsider,other.body.board_id,"board:read","Wave53 unrelated grant"));
  const rows=[];
  const phase=async(label,publicRead,version)=>{
    const actual=await get(op);assert.deepEqual(actual,{status:200,body:{board_id:board,visibility:publicRead?"public":"private",version}});
    const results=[];
    for(const [account,role,allowed,write] of [[owner,"owner",true,true],[editor,"member",true,true],[viewer,"viewer",true,false],[outsider,"viewer",publicRead,false]]){
      const read=await observePrivateBoard({page:account.page,api,board,label:account===outsider?"nonmember":role,role,allowed});
      const result=await verifyPrivateWrite({page:account.page,api,board,label:read.label,allowed:write});
      if(allowed){const snap=await api(account.page,"canvas?board_id="+board);assert.equal(snap.body.public_read,account===outsider);assert.equal(snap.body.visibility,publicRead?"public":"private");assert.ok(snap.body.entities.some(e=>e.id===note&&e.payload.content.markdown===body));}
      results.push({...read,writeStatus:result.status});
    }
    const blocked=await client.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:note}});assert.equal(blocked.isError,true);
    const directory=await api(outsider.page,"boards");assert.equal(directory.status,200);assert.ok(!JSON.stringify(directory.body).includes(board));
    const grants=await api(outsider.page,"account/connected-apps");assert.ok(!grants.body.grants.some(g=>g.boardId===board));
    assert.deepEqual((await api(op,"members?board_id="+board)).body.members,beforeMembers);
    rows.push({label,version,results,mcpDenied:true,membershipUnchanged:true});
  };
  try{
    await phase("private",false,1);
    for(const person of [editor,viewer,outsider])assert.equal((await set(person.page,"public",1)).status,403);
    assert.equal((await set(op,"public",1)).status,200);
    assert.equal((await set(op,"private",1)).status,409);
    await phase("public",true,2);
    const asset=await api(outsider.page,"assets?board_id="+board+"&asset_id="+randomUUID());assert.equal(asset.status,403);
    const doc=await api(outsider.page,"canvas/doc-search",{board_id:board,query:"Public fixture"});assert.equal(doc.status,403);
    // Native public board mount and automatic eviction on owner transition.
    const p=outsider.page;
    await navigateStyled(p,origin+"/boards/"+board);
    const host=p.locator("[data-canvas-host]"),opt={timeout:30000};
    await expect(host).toBeVisible(opt);
    // Use the real Fit board control. The control is present before hydration,
    // so repeat this read-only action until the hydrated scene has fitted.
    const fit=p.getByRole("button",{name:"Fit board",exact:true});
    await expect(fit).toBeVisible(opt);
    const zoom=()=>host.evaluate(el=>{
      const overlay=el.children[1];
      return overlay?new DOMMatrix(getComputedStyle(overlay).transform).a:1;
    });
    const zoomBefore=await zoom();
    await expect.poll(async()=>{await fit.click();return await zoom();},opt).toBeLessThan(0.35);
    const zoomAfter=await zoom();
    assert.ok(Number.isFinite(zoomAfter)&&zoomAfter>0&&zoomAfter<0.35);
    const contents=p.locator("summary").filter({hasText:"Board contents"});
    await expect(contents).toBeVisible(opt);
    await contents.click();
    const list=contents.locator("..");
    await expect(list.getByText("Public fixture note",{exact:true})).toBeVisible(opt);
    await expect(list.getByText("Public fixture overview anchor",{exact:true})).toBeVisible(opt);
    assert.equal((await set(op,"private",2)).status,200);
    await expect(p).toHaveURL(url=>url.pathname==="/boards"&&url.searchParams.get("access")==="removed",{timeout:30000});
    await phase("private-again",false,3);
    await save("wave53-visibility-result",{rows,assetDenied:true,docSearchDenied:true,staleDenied:true,nonOwnerDenied:true,nativePublicRead:true,zoomBefore,zoomAfter,automaticEviction:true,independentMcpGrant:true});
    console.log("WAVE53_VISIBILITY_PASS");
  }finally{await client.close();}
}
