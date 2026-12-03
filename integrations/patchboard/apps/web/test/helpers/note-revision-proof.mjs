import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function noteRevisionProof({owner,viewer,board,origin,api,authorize,connect,success,save}){
  const page=owner.page,other=viewer.page,id=randomUUID();
  await navigateStyled(page,origin+"/boards/"+board);
  const grant=await authorize(owner,board,"board:read board:write","Revision fixture");
  const writer=await connect(grant);
  const writerTools=new Set((await writer.listTools()).tools.map(tool=>tool.name));
  assert.ok(writerTools.has("restore_latest_note_revision"));
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  let reader;
  try{
    await call("write_note",{id,title:"Saved revision fixture",markdown:"first",note_type:"rectangle",x:20,y:90});
    const original=await call("get_canvas_entity",{entity_id:id});
    assert.equal(original.version,1);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});
    assert.equal(invite.status,201);
    const joined=await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});
    assert.equal(joined.status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Independent revision viewer"));
    const viewerTools=new Set((await reader.listTools()).tools.map(tool=>tool.name));
    assert.ok(!viewerTools.has("restore_latest_note_revision"));
    const read=()=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
    const restore=(version,request=randomUUID(),p=page)=>api(p,"canvas/restore-latest",{board_id:board,entity_id:id,expected_version:version,request_id:request});
    assert.equal((await restore(1)).status,404);
    const updated=await api(page,"canvas/patch",{board_id:board,entity_id:id,expected_version:1,request_id:randomUUID(),field_patch:{content_markdown:"second"}});
    assert.equal(updated.status,200);assert.equal(updated.body.version,2);
    assert.equal((await restore(2,randomUUID(),other)).status,403);
    assert.equal((await writer.callTool({name:"restore_latest_note_revision",arguments:{board_id:board,entity_id:id,expected_version:1,request_id:randomUUID()}})).isError,true);
    const request=randomUUID();
    const mcpRestore=()=>writer.callTool({name:"restore_latest_note_revision",arguments:{board_id:board,entity_id:id,expected_version:2,request_id:request}}).then(success);
    const restored=await mcpRestore();
    assert.equal(restored.entity.version,3);assert.equal(restored.entity.payload.content.markdown,"first");
    assert.deepEqual(await mcpRestore(),{...restored,replayed:true});
    assert.equal((await restore(2,request)).body.replayed,true);
    assert.equal((await restore(2)).status,409);
    assert.equal((await writer.callTool({name:"restore_latest_note_revision",arguments:{board_id:board,entity_id:id,expected_version:2,request_id:request,extra:true}})).isError,true);
    assert.deepEqual(await read(),restored.entity);
    const deleted=await api(page,"canvas/delete",{board_id:board,entity_id:id,expected_version:3});
    assert.equal(deleted.status,200);
    const listing=await reader.callTool({name:"list_canvas_entities",arguments:{board_id:board,limit:500}}).then(success);
    assert.ok(!listing.entities.some(e=>e.id===id),"deleted note is visible to independent viewer");
    assert.equal((await read()),null);
    const deleteRestoreRequest=randomUUID();
    const revived=await writer.callTool({name:"restore_latest_note_revision",arguments:{board_id:board,entity_id:id,expected_version:4,request_id:deleteRestoreRequest}}).then(success);
    assert.equal(revived.entity.id,id);assert.equal(revived.entity.version,5);
    assert.deepEqual(revived.entity.payload,{...original.payload,version:5});
    assert.deepEqual(await read(),revived.entity);
    const replay=await writer.callTool({name:"restore_latest_note_revision",arguments:{board_id:board,entity_id:id,expected_version:4,request_id:deleteRestoreRequest}}).then(success);
    assert.deepEqual(replay,{...revived,replayed:true});
    await navigateStyled(other,origin+"/boards/"+board+"?center="+id);
    await expect(other.locator("[data-canvas-host]")).toBeVisible({timeout:30000});
    assert.deepEqual(await read(),revived.entity);
    await save("note-revision-result",{missingSnapshot:true,staleRejected:true,viewerDenied:true,viewerToolAbsent:true,replay:true,deletedHidden:true,originalId:true,independentMcp:true,httpSharedReceipt:true,version:5});
    const results=[];
    for(const peerChanged of [false,true]){
      const groupId=randomUUID(),noteId=randomUUID(),peerId=randomUUID(),get=entity_id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id}}).then(success);
      await call("write_note",{id:noteId,title:"Grouped saved note",markdown:"Saved grouped body",note_type:"rectangle",x:20,y:90});
      await call("write_note",{id:peerId,title:"Grouped peer",markdown:"Peer body",note_type:"rectangle",x:440,y:90});
      await call("group_canvas_entities",{entities:[noteId,peerId].map(entity_id=>({entity_id,expected_version:1})),mode:"group",group_id:groupId,request_id:randomUUID()});
      const grouped=await get(noteId),peer=await get(peerId);
      assert.equal((await api(page,"canvas/delete",{board_id:board,entity_id:noteId,expected_version:grouped.version})).status,200);
      assert.equal(await get(noteId),null);
      if(peerChanged)await call("patch_canvas_entity",{entity_id:peerId,expected_version:peer.version,request_id:randomUUID(),field_patch:{content_markdown:"Competing peer edit"}});
      const fixed=await get(peerId),cmd={board_id:board,entity_id:noteId,expected_version:grouped.version+1,request_id:randomUUID()};
      const denied=await api(other,"canvas/restore-latest",cmd);assert.equal(denied.status,403);
      if(peerChanged){
        const refusal=await api(page,"canvas/restore-latest",cmd);assert.equal(refusal.status,404);
        assert.equal((await writer.callTool({name:"restore_latest_note_revision",arguments:cmd})).isError,true);
        assert.equal(await get(noteId),null);assert.deepEqual(await get(peerId),fixed);
        results.push({peerChanged:true,refused:true,peerUnchanged:true});
      }else{
        const committed=await writer.callTool({name:"restore_latest_note_revision",arguments:cmd}).then(success);
        assert.equal(committed.entity.id,noteId);assert.equal(committed.entity.version,grouped.version+2);
        assert.deepEqual(committed.entity.payload,{...grouped.payload,version:grouped.version+2});
        const replay=await api(page,"canvas/restore-latest",cmd);assert.equal(replay.status,200);assert.deepEqual(replay.body,{...committed,replayed:true});
        await navigateStyled(other,origin+"/boards/"+board+"?center="+noteId);
        await expect(other.locator("[data-canvas-host]")).toBeVisible({timeout:30000});
        assert.deepEqual(await get(noteId),committed.entity);assert.deepEqual(await get(peerId),fixed);
        results.push({peerChanged:false,restored:true,version:committed.entity.version,exactReplay:true,independentMcp:true,peerUnchanged:true});
      }
    }
    await save("grouped-note-revision-result",{results});
    console.log("GROUPED_NOTE_REVISION_PASS");
    console.log("NOTE_REVISION_PROOF_PASS");
  }finally{if(reader)await reader.close();await writer.close();}
}
