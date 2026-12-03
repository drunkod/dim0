import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

export async function sheetSubtreeInterfacesProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence}){
  const page=owner.page,opt={timeout:30000},url=origin+"/boards/"+board,provider="https://api.openai.com/v1/chat/completions";
  const writer=await connect(await authorize(owner,board,"board:read board:write","Sheet subtree interface writer"));let reader,stage="fixtures";
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const get=id=>call("get_canvas_entity",{entity_id:id});
  const createTree=async(prefix,x)=>{
    const root=randomUUID(),child=randomUUID(),external=randomUUID(),link=randomUUID();
    await call("write_note",{id:root,title:prefix+" root",markdown:`:::page ${child}\n${prefix} child\n:::\nRoot body`,note_type:"sheet",x,y:80});
    const parent=await get(root);
    await call("create_canvas_entity",{kind:"node",payload:{...parent.payload,id:child,version:1,sheetParentId:root,label:{markdown:prefix+" child"},content:{markdown:"Owned child"}}});
    await call("write_note",{id:external,title:prefix+" external",markdown:`:::page ${root}\n${prefix} root\n:::\nIndependent body`,note_type:"sheet",x,y:700});
    await call("link_notes",{id:link,source_id:root,target_id:external});
    const records=await Promise.all([root,child,link].map(get));
    return {root,child,link,external,externalBefore:await get(external),records,command:{root_id:root,entities:records.map(r=>({entity_id:r.id,expected_version:r.version})),request_id:randomUUID()}};
  };
  try{
    const first=await createTree("MCP tree",40),second=await createTree("Native chat tree",740);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    assert.equal((await api(viewer.page,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Independent subtree reader"));
    const read=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
    const confirmViewer=await api(viewer.page,"canvas/delete-sheet-subtree",{board_id:board,...second.command});assert.equal(confirmViewer.status,403);
    for(const r of second.records)assert.deepEqual(await read(r.id),r);
    stage="fresh external MCP subtree deletion";
    const mcpReceipt=await call("delete_sheet_subtree",first.command);assert.equal(mcpReceipt.replayed,false);
    assert.equal(mcpReceipt.entities.length,3);assert.deepEqual(await call("delete_sheet_subtree",first.command),{...mcpReceipt,replayed:true});
    for(const r of first.records)assert.equal(await read(r.id),null);
    assert.deepEqual(await read(first.external),first.externalBefore);
    stage="native composer reads MCP deletion then requests separate subtree deletion";
    await navigateStyled(page,url);
    let turn=0,chatReceipt;
    await page.route(provider,async route=>{
      const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
      const names=body.tools.map(t=>t.function.name);assert.ok(names.includes("get_canvas_entity")&&names.includes("delete_sheet_subtree"));
      const tool=(name,args,id)=>({tool_calls:[{index:0,id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});let delta;
      if(turn===0)delta=tool("get_canvas_entity",{entity_id:first.root},"mcp-delete-readback");
      else if(turn===1){assert.deepEqual(JSON.parse(body.messages.at(-1).content),{ok:false,error:"tool_rejected",tool:"get_canvas_entity",message:"Entity not found"});delta=tool("delete_sheet_subtree",second.command,"native-fresh-subtree-delete")}
      else if(turn===2){chatReceipt=JSON.parse(body.messages.at(-1).content);assert.equal(chatReceipt.replayed,false);assert.equal(chatReceipt.entities.length,3);delta={content:"Both Sheet subtree deletions verified."}}
      else throw new Error("Unexpected subtree fixture model turn "+turn);
      turn++;await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await page.getByRole("button",{name:"Model settings",exact:true}).click();await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");await page.getByLabel("Provider API key").fill("synthetic-test-key");await page.getByRole("button",{name:"Done",exact:true}).click();
    await page.getByLabel("Ask this board").fill("Read the externally deleted Sheet, then delete the other exact approved Sheet subtree.");await page.getByRole("button",{name:"Send",exact:true}).click();
    const dialog=page.getByRole("alertdialog");await expect(dialog).toContainText("Delete this Sheet and its subtree?",opt);
    for(const r of second.records){await expect(dialog).toContainText(r.id+" @ version "+r.version,opt);assert.deepEqual(await read(r.id),r)}
    await expect(dialog.getByRole("button",{name:"Allow for this request",exact:true})).toHaveCount(0);
    await page.screenshot({path:join(evidence,"diagnostics","native-sheet-subtree-confirm.png"),animations:"disabled"});
    const request=page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/patchboard-private/api/canvas/delete-sheet-subtree");
    await dialog.getByRole("button",{name:"Allow once",exact:true}).click();const response=await request;assert.equal(response.status(),200);
    assert.deepEqual(response.request().postDataJSON(),{board_id:board,...second.command});const receipt=await response.json();
    await expect(page.getByRole("log")).toContainText("Both Sheet subtree deletions verified.",opt);assert.equal(turn,3);assert.deepEqual(chatReceipt,receipt);
    for(const r of second.records)assert.equal(await read(r.id),null);
    assert.deepEqual(await read(second.external),second.externalBefore);
    assert.deepEqual(await call("delete_sheet_subtree",second.command),{...receipt,replayed:true});
    await page.screenshot({path:join(evidence,"diagnostics","native-sheet-subtree-confirmed.png"),animations:"disabled"});
    await save("sheet-subtree-interfaces-result",{passed:true,mcpReceipt,chatReceipt,nativeReadAfterMcp:true,independentMcpReadAfterNative:true,viewerDenied:true,externalUnchanged:true,exactReplays:true,controlledModel:true});console.log("SHEET_SUBTREE_INTERFACES_PASS");
  }catch(error){await save("sheet-subtree-interfaces-failure",{stage,error:String(error)});throw error}
  finally{await page.unroute(provider).catch(()=>{});await Promise.allSettled([writer.close(),reader?.close()])}
}
