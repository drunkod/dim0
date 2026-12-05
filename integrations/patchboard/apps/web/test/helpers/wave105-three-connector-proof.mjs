import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function threeConnectorProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence}){
  const page=owner.page,other=viewer.page,url=origin+"/boards/"+board,opt={timeout:30000};
  // Ordinary shapes and connector labels are painted, not DOM text. Observe
  // the existing renderer's real text calls and bitmap blits without changing
  // its behavior. Each full navigation starts a fresh observation.
  await other.addInitScript(()=>{
    const markers=new WeakMap(),seen=new Set(),proto=CanvasRenderingContext2D.prototype;
    const mark=(canvas,values)=>{
      const set=markers.get(canvas)??new Set();
      for(const value of values)set.add(value);
      markers.set(canvas,set);
      if(canvas.isConnected&&canvas.closest?.("[data-canvas-host]"))for(const value of values)seen.add(value);
    };
    const fill=proto.fillText,blit=proto.drawImage;
    proto.fillText=function(text,...args){
      const result=fill.call(this,text,...args);
      if(/^Wave105(?:Saved|Stale)(?:Hub|Peer[A-C]|Link[A-C])$/.test(String(text)))mark(this.canvas,[String(text)]);
      return result;
    };
    proto.drawImage=function(source,...args){
      const result=blit.call(this,source,...args);
      const values=markers.get(source);
      if(values)mark(this.canvas,values);
      return result;
    };
    window.__wave105ScenePaint=()=>[...seen].sort();
  });
  await navigateStyled(page,url);
  const writer=await connect(await authorize(owner,board,"board:read board:write","Wave105 linked revision writer"));
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  let reader;
  try{
    assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    const joined=await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});assert.equal(joined.status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Wave105 independent three-connector Viewer"));
    const tools=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(tools.includes("get_canvas_entity")&&tools.includes("list_canvas_entities"));
    assert.ok(!tools.includes("delete_canvas_entity")&&!tools.includes("restore_latest_note_revision"));
    const get=entity_id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id}}).then(success);
    const list=async()=>{
      const inventory=await reader.callTool({name:"list_canvas_entities",arguments:{board_id:board,limit:500}}).then(success);
      assert.equal(inventory.next_offset,null);
      const response=await api(other,"canvas?board_id="+board);assert.equal(response.status,200);assert.equal(response.body.role,"viewer");
      const sort=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
      assert.deepEqual(sort(inventory.entities),sort(response.body.entities));return sort(inventory.entities);
    };
    const results=[];
    for(const competing of [false,true]){
      const noteId=randomUUID(),peerIds=[randomUUID(),randomUUID(),randomUUID()],linkIds=[randomUUID(),randomUUID(),randomUUID()];
      const prefix="Wave105"+(competing?"Stale":"Saved"),title=prefix+"Hub",peerTitles=peerIds.map((_,i)=>prefix+"Peer"+"ABC"[i]),linkTitles=linkIds.map((_,i)=>prefix+"Link"+"ABC"[i]),offset=competing?1800:0,paintStages=[];
      const note=async(id,title,x,y)=>call("write_note",{id,title,markdown:title,note_type:"rectangle",x,y});
      await note(noteId,title,500+offset,280);
      for(const [i,id] of peerIds.entries())await note(id,peerTitles[i],120+i*350+offset,90+i%2*430);
      for(const [i,id] of linkIds.entries())await call("link_notes",{id,source_id:i===1?peerIds[i]:noteId,target_id:i===1?noteId:peerIds[i],label:linkTitles[i]});
      const ids=[noteId,...peerIds,...linkIds],snapshot=()=>Promise.all(ids.map(get));
      const before=await snapshot(),[original,...rest]=before,peers=rest.slice(0,3),links=rest.slice(3);
      assert.ok(before.every(row=>row.version===1));
      const approved={board_id:board,entity_id:noteId,expected_version:1,incident_links:[2,0,1].map(i=>({entity_id:linkIds[i],expected_version:links[i].version}))};
      const present=async(expected)=>{
        const rows=(await list()).filter(row=>ids.includes(row.id));
        assert.deepEqual(rows,[...expected].filter(Boolean).sort((a,b)=>a.id.localeCompare(b.id)));
        assert.deepEqual(await snapshot(),expected);
      };
      await present(before);
      const assertPaint=async(visible,stage)=>{
        await expect(other.locator("[data-canvas-host]")).toBeVisible(opt);
        const removedMarkers=[title,...linkTitles];
        const expected=visible?[...removedMarkers,...peerTitles]:[peerTitles[0]];
        const observe=()=>other.evaluate(()=>window.__wave105ScenePaint?.()??[]);
        await expect.poll(async()=>{const painted=await observe();return expected.every(value=>painted.includes(value));},opt).toBe(true);
        const painted=await observe();
        if(!visible)assert.ok(removedMarkers.every(value=>!painted.includes(value)),JSON.stringify({stage,painted,removedMarkers}));
        await other.screenshot({path:join(evidence,"diagnostics",prefix+"-"+stage+".png"),animations:"disabled"});
        paintStages.push({stage,visible,expected,painted});
      };
      const render=async(visible,stage)=>{
        await navigateStyled(other,url+"?center="+(visible?noteId:peerIds[0]));
        await assertPaint(visible,stage);
      };
      await render(true,"before");
      assert.equal((await api(other,"canvas/delete",approved)).status,403);
      for(const bad of [{...approved,incident_links:approved.incident_links.slice(1)},
        {...approved,incident_links:[approved.incident_links[0],approved.incident_links[0],approved.incident_links[1]]},
        {...approved,incident_links:[{...approved.incident_links[0],expected_version:2},...approved.incident_links.slice(1)]}]){
        assert.equal((await writer.callTool({name:"delete_canvas_entity",arguments:bad})).isError,true);
        await present(before);
      }
      const removed=await writer.callTool({name:"delete_canvas_entity",arguments:approved}).then(success);
      assert.deepEqual(removed,{id:noteId,deleted:true});
      const absent=[null,...peers,null,null,null];await present(absent);await render(false,"deleted");
      if(competing)await call("patch_canvas_entity",{entity_id:peerIds[2],expected_version:1,request_id:randomUUID(),field_patch:{content_markdown:"Wave105 competing third peer edit"}});
      const fixed=await get(peerIds[2]);
      const command={board_id:board,entity_id:noteId,expected_version:2,request_id:randomUUID()};
      assert.equal((await api(other,"canvas/restore-latest",command)).status,403);
      const restore=()=>writer.callTool({name:"restore_latest_note_revision",arguments:command}).then(success);
      if(competing){
        assert.equal((await writer.callTool({name:"restore_latest_note_revision",arguments:command})).isError,true);
        assert.equal((await api(page,"canvas/restore-latest",command)).status,409);
        const unchanged=[null,peers[0],peers[1],fixed,null,null,null];
        await present(unchanged);await render(false,"refused");
        results.push({competing,ids,command,zeroPartialWrites:true,unchanged,independentViewer:true,paintStages});
      }else{
        const result=await restore(),revive=row=>({...row,version:3,payload:{...row.payload,version:3}});
        const expected=[revive(original),...peers,...links.map(revive)];
        assert.deepEqual(result.entity,expected[0]);
        await present(expected);
        assert.deepEqual(await restore(),{...result,replayed:true});
        const replay=await api(page,"canvas/restore-latest",command);assert.equal(replay.status,200);assert.deepEqual(replay.body,{...result,replayed:true});
        await render(true,"restored");await other.reload({waitUntil:"load"});
        await assertPaint(true,"reloaded");
        await present(expected);
        results.push({competing,ids,noteId,peerIds,linkIds,command,original:before,restored:expected,noteVersion:3,linkVersions:[3,3,3],peerVersions:[1,1,1],exactReplay:true,sharedHttpReceipt:true,independentMcp:true,viewerReload:true,paintStages});
      }
    }
    await save("diagnostics/wave105-three-connector-result",{results,viewerDenied:true,allApprovalsVerified:true,actualMcpMutation:true});
    console.log("WAVE105_THREE_CONNECTOR_MCP_PASS",JSON.stringify({noteVersion:3,links:[3,3,3],peers:[1,1,1],exactReplay:true,staleThirdPeerRejected:true}));
  }finally{await reader?.close().catch(()=>{});await writer.close()}
}
