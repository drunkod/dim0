import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function emptyFolderRevisionProof({owner,viewer,board,origin,api,authorize,connect,success,save}){
  const page=owner.page,other=viewer.page,id=randomUUID(),childId=randomUUID(),peerId=randomUUID(),url=origin+"/boards/"+board,opt={timeout:30000};
  const writer=await connect(await authorize(owner,board,"board:read board:write","Empty folder revision writer"));
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  let reader;
  try{
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    assert.equal((await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Independent empty folder revision viewer"));
    const read=(name,args)=>reader.callTool({name,arguments:{board_id:board,...args}}).then(success);
    const get=entity_id=>read("get_canvas_entity",{entity_id});
    const inventory=async()=> (await read("list_canvas_entities",{limit:500})).entities;
    const viewerTools=new Set((await reader.listTools()).tools.map(tool=>tool.name));assert.ok(!viewerTools.has("restore_latest_note_revision"));
    await call("create_folder",{id,title:"Saved empty folder",x:20,y:90});
    await call("write_note",{id:peerId,title:"Unchanged peer",markdown:"Peer body",note_type:"rectangle",x:400,y:90});
    const original=await get(id),peer=await get(peerId);
    assert.equal(original.version,1);assert.equal((await read("navigate",{target:id})).child_count,0);
    await call("write_note",{id:childId,title:"Child",markdown:"Child",parent_id:id,note_type:"rectangle",x:0,y:0});
    const before=await inventory();
    const refused=await writer.callTool({name:"delete_canvas_entity",arguments:{board_id:board,entity_id:id,expected_version:1}});
    assert.equal(refused.isError,true);assert.match(JSON.stringify(refused.content),/FOLDER_NOT_EMPTY/);
    assert.deepEqual(await inventory(),before);
    await call("delete_canvas_entity",{entity_id:childId,expected_version:1});
    await call("delete_canvas_entity",{entity_id:id,expected_version:1});
    assert.equal(await get(id),null);assert.ok(!(await inventory()).some(row=>row.id===id));
    const command={entity_id:id,expected_version:2,request_id:randomUUID()};
    const denied=await api(other,"canvas/restore-latest",{board_id:board,...command});assert.equal(denied.status,403);
    const stale=await writer.callTool({name:"restore_latest_note_revision",arguments:{board_id:board,...command,expected_version:1,request_id:randomUUID()}});
    assert.equal(stale.isError,true);assert.equal(await get(id),null);assert.deepEqual(await get(peerId),peer);
    const restored=await call("restore_latest_note_revision",command);assert.equal(restored.replayed,false);
    assert.equal(restored.entity.id,id);assert.equal(restored.entity.version,3);assert.deepEqual(restored.entity.payload,{...original.payload,version:3});
    assert.deepEqual(await call("restore_latest_note_revision",command),{...restored,replayed:true});
    const httpReplay=await api(page,"canvas/restore-latest",{board_id:board,...command});assert.equal(httpReplay.status,200);assert.deepEqual(httpReplay.body,{...restored,replayed:true});
    assert.deepEqual(await get(id),restored.entity);assert.deepEqual(await get(peerId),peer);
    assert.equal((await read("navigate",{target:id})).child_count,0);
    await navigateStyled(other,url+"?root_id="+id);await expect(other.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText("Saved empty folder",opt);
    await other.reload({waitUntil:"load"});await expect(other.getByRole("navigation",{name:"Breadcrumb",exact:true})).toContainText("Saved empty folder",opt);
    assert.deepEqual(await get(id),restored.entity);assert.equal((await read("navigate",{target:id})).child_count,0);
    await save("empty-folder-revision-result",{boardId:board,folderId:id,version:3,childCount:0,originalPayload:true,actualMcpDeletion:true,actualMcpRestore:true,independentViewer:true,viewerReload:true,exactReplay:true,httpSharedReceipt:true,nonemptyDenied:true,viewerDenied:true,staleDenied:true,peerUnchanged:true});
    console.log("EMPTY_FOLDER_REVISION_PASS",id,3);
  }finally{await Promise.allSettled([writer.close(),reader?.close()])}
}
