import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function boardDeletionProof({owner,editor,viewer,board,origin,api,authorize,connect,success,save}){
  const options={timeout:30000},page=owner.page,url=origin+"/boards/"+board;
  const title="Persistent catalog rehearsal",path="boards/delete";
  const readFromSession=async(person,path)=>{
    const response=await person.page.context().request.get(origin+"/patchboard-private/api/"+path,{failOnStatusCode:false,headers:{accept:"application/json","cache-control":"no-store"}});
    return {status:response.status(),body:await response.json()};
  };
  const member=async(person,role)=>{
    const issued=await api(page,"invite",{board_id:board,role});assert.equal(issued.status,201);
    const token=new URL(issued.body.invite_url).searchParams.get("invite");
    assert.ok(token);
    const joined=await api(person.page,"join",{board_id:board,token});assert.equal(joined.status,200);
    await navigateStyled(person.page,url);
  };
  await member(editor,"editor");await member(viewer,"viewer");
  const openSidebar=async p=>{
    const sidebar=p.locator('[data-sidebar="sidebar"]').filter({has:p.getByText("SashAI",{exact:true})});
    if(!await sidebar.isVisible())await p.getByRole("button",{name:"Toggle Sidebar",exact:true}).click();
    await expect(sidebar.getByRole("button",{name:title,exact:true})).toBeVisible(options);
    return sidebar;
  };
  for(const person of [editor,viewer]){
    const sidebar=await openSidebar(person.page);
    await expect(sidebar.getByRole("button",{name:"Delete board: "+title,exact:true})).toHaveCount(0);
    assert.equal((await api(person.page,path,{board_id:board,request_id:randomUUID()})).status,403);
  }
  const reader=await connect(await authorize(editor,board,"board:read","Deleted board independent read"));
  const viewerReader=await connect(await authorize(viewer,board,"board:read","Deleted board independent viewer read"));
  const writer=await connect(await authorize(owner,board,"board:read board:write","Deleted board owner write"));
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const note=randomUUID();
  await call("write_note",{id:note,note_type:"rectangle",title:"Disposable deletion note",markdown:"Fixture body",x:20,y:20});
  const before=await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:note}}).then(success);
  assert.ok(JSON.stringify(before).includes("Fixture body"));
  const viewerBefore=await viewerReader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:note}}).then(success);
  assert.deepEqual(viewerBefore,before);
  await navigateStyled(page,url);
  const sidebar=await openSidebar(page);
  const boardRow=sidebar.getByRole("button",{name:title,exact:true});
  await boardRow.hover();
  const action=sidebar.getByRole("button",{name:"Delete board: "+title,exact:true});
  let requests=0,committed,body;
  const pattern="**/patchboard-private/api/boards/delete";
  await page.route(pattern,async route=>{
    requests++;
    body=route.request().postDataJSON();
    const response=await route.fetch();
    assert.equal(response.status(),200);
    committed=await response.json();
    assert.deepEqual(committed,{boardId:board,deleted:true,replayed:false});
    // Real Jazz commit, deliberately lose its response.
    await route.abort("failed");
  });
  await action.click();
  const dialog=page.getByRole("alertdialog");
  await expect(dialog).toBeVisible(options);
  await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  assert.equal(requests,0);
  assert.equal((await api(page,"canvas?board_id="+board)).status,200);
  await boardRow.hover();await action.click();
  await dialog.getByRole("button",{name:"Delete",exact:true}).click();
  await expect.poll(()=>committed?.deleted,options).toBe(true);
  await expect.poll(async()=>(await readFromSession(owner,"canvas?board_id="+board)).status,options).toBe(403);
  assert.equal(requests,1);
  await page.unroute(pattern);
  for(const person of [editor,viewer]){
    assert.equal((await readFromSession(person,"canvas?board_id="+board)).status,403);
    const catalogue=await readFromSession(person,"boards");assert.equal(catalogue.status,200);
    assert.ok(!catalogue.body.boards.some(row=>row.board_id===board));
  }
  for(const client of [reader,viewerReader,writer]){
    const denied=await client.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:note}}).catch(()=>({isError:true}));
    assert.equal(denied.isError,true);
  }
  await navigateStyled(page,origin+"/boards");
  const reloadSidebar=page.locator('[data-sidebar="sidebar"]').filter({has:page.getByText("SashAI",{exact:true})});
  if(!await reloadSidebar.isVisible())await page.getByRole("button",{name:"Toggle Sidebar",exact:true}).click();
  const retry=reloadSidebar.getByRole("button",{name:"Retry deletion: "+title,exact:true});
  await expect(retry).toBeVisible(options);
  let replay;
  await page.route(pattern,async route=>{
    assert.deepEqual(route.request().postDataJSON(),body);
    const response=await route.fetch();assert.equal(response.status(),200);
    replay=await response.json();await route.fulfill({response});
  });
  await retry.click();
  await expect.poll(()=>replay?.replayed,options).toBe(true);
  await expect(retry).toHaveCount(0,options);
  const catalogue=await readFromSession(owner,"boards");assert.equal(catalogue.status,200);
  assert.ok(!catalogue.body.boards.some(row=>row.board_id===board));
  await expect(page.locator("main").getByRole("button",{name:new RegExp(title)})).toHaveCount(0,options);
  const repeat=await api(page,path,body);assert.equal(repeat.status,200);assert.deepEqual(repeat.body,{boardId:board,deleted:true,replayed:true});
  await reader.close();await viewerReader.close();await writer.close();
  const result={cancelNoRequest:true,editorViewerDenied:true,committedResponseLost:true,exactReplayAfterReload:true,memberReadDenied:true,mcpReadDenied:true,viewerMcpReadDenied:true,directoryRemoved:true};
  await save("board-deletion-result",result);console.log("BOARD_DELETION_PASS",JSON.stringify(result));return result;
}
