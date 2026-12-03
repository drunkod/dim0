import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

/** Prove scoped canvas paging parity and access checks across HTTP and MCP. */
export async function canvasPageTransportProof({owner,viewer,board,origin,api,authorize,connect,success,save}) {
  const ownerClient=await connect(await authorize(owner,board,"board:read board:write","Canvas page transport owner"));
  const call=(client,args)=>client.callTool({name:"list_canvas_entities",arguments:{board_id:board,...args}});
  const folder=randomUUID(),ids=[randomUUID(),randomUUID(),randomUUID(),randomUUID(),randomUUID()],clients=[ownerClient];
  try {
    success(await ownerClient.callTool({name:"create_folder",arguments:{board_id:board,id:folder,title:"Transport folder",x:0,y:0,parent_id:null}}));
    for(let i=0;i<ids.length;i++)success(await ownerClient.callTool({name:"write_note",arguments:{board_id:board,id:ids[i],title:"Transport note "+i,markdown:"Body "+i,note_type:"rectangle",x:0,y:0,parent_id:i<3?folder:null}}));
    const invitation=await api(owner.page,"invite",{board_id:board,role:"viewer"});assert.equal(invitation.status,201);
    const joined=await api(viewer.page,"join",{board_id:board,token:new URL(invitation.body.invite_url).searchParams.get("invite")});assert.equal(joined.status,200);
    const viewerClient=await connect(await authorize(viewer,board,"board:read","Canvas page transport viewer"));clients.push(viewerClient);
    const http=async(args)=>{
      const query=new URLSearchParams({board_id:board});
      for(const [key,value] of Object.entries(args))query.set(key,value===null?"null":String(value));
      return api(viewer.page,"canvas/page?"+query.toString());
    };
    const firstArgs={parent_id:null,cursor:null,projection:"metadata",limit:1};
    const firstMcp=success(await call(viewerClient,firstArgs));
    const firstHttp=await http(firstArgs);assert.equal(firstHttp.status,200);assert.deepEqual(firstHttp.body,firstMcp);
    assert.equal(firstMcp.entities.length,1);assert.equal(firstMcp.projection,"metadata");assert.equal(firstMcp.has_more,true);
    const nextArgs={parent_id:null,projection:"metadata",limit:1,cursor:firstMcp.next_cursor};
    const nextMcp=success(await call(viewerClient,nextArgs));
    const nextHttp=await http(nextArgs);assert.equal(nextHttp.status,200);assert.deepEqual(nextHttp.body,nextMcp);
    const omitted=success(await call(viewerClient,{projection:"metadata",limit:1}));
    const omittedHttp=await http({projection:"metadata",limit:1});assert.equal(omittedHttp.status,200);assert.deepEqual(omittedHttp.body,omitted);
    const legacyMcp=success(await call(viewerClient,{}));
    const legacyHttp=await http({});assert.equal(legacyHttp.status,200);assert.deepEqual(legacyHttp.body,legacyMcp);
    assert.deepEqual(Object.keys(legacyMcp).sort(),["board_id","entities","next_offset"]);
    for(const args of [
      {projection:"metadata",cursor:"bad.cursor"},
      {projection:"metadata",parent_id:null,offset:0},
      {projection:"metadata",kind:"invalid"},
    ]){
      const bad=await call(viewerClient,args);assert.equal(bad.isError,true);
      const response=await http(args);assert.equal(response.status,400);
    }
    const foreign=await api(viewer.page,"boards",{title:"Canvas page foreign cursor"});assert.equal(foreign.status,201);
    const foreignClient=await connect(await authorize(viewer,foreign.body.board_id,"board:read board:write","Foreign canvas page board"));clients.push(foreignClient);
    for(let i=0;i<2;i++)success(await foreignClient.callTool({name:"write_note",arguments:{board_id:foreign.body.board_id,id:randomUUID(),title:"Foreign "+i,markdown:"Foreign",note_type:"rectangle",x:0,y:0,parent_id:null}}));
    const foreignPage=success(await foreignClient.callTool({name:"list_canvas_entities",arguments:{board_id:foreign.body.board_id,projection:"metadata",limit:1}}));assert.ok(foreignPage.next_cursor);
    const changedCursor=await call(viewerClient,{projection:"metadata",limit:1,cursor:foreignPage.next_cursor});assert.equal(changedCursor.isError,true);
    assert.equal((await http({projection:"metadata",cursor:foreignPage.next_cursor})).status,400);
    const changedFilter={projection:"metadata",kind:"node",parent_id:null,cursor:firstMcp.next_cursor};
    assert.equal((await call(viewerClient,changedFilter)).isError,true);assert.equal((await http(changedFilter)).status,400);
    assert.equal((await api(viewer.page,"canvas/page?board_id="+board+"&limit=1&limit=2")).status,400);
    assert.equal((await api(viewer.page,"canvas/page?board_id="+board+"&unknown=1")).status,400);
    const denied=await viewerClient.callTool({name:"list_canvas_entities",arguments:{board_id:foreign.body.board_id}});assert.equal(denied.isError,true);
    const removed=await api(owner.page,"members/remove",{board_id:board,user_id:viewer.identity.accountId});assert.equal(removed.status,200);assert.equal(removed.body.removed,true);
    const afterRemoval=await http(nextArgs);assert.equal(afterRemoval.status,403);
    let denial;
    try{denial=await call(viewerClient,nextArgs);}catch(error){assert.ok(error instanceof StreamableHTTPError&&error.code===401);denial={isError:true};}
    assert.equal(denial.isError,true);
    const ownerPage=success(await call(ownerClient,{projection:"metadata",limit:1}));assert.equal(ownerPage.entities.length,1);
    const result={board_id:board,entity_ids:ids,http_mcp_metadata_pages_match:true,legacy_exact_shape:true,invalid_queries_rejected:true,foreign_cursor_rejected:true,unauthorized_board_denied:true,membership_revocation_enforced:true,owner_access_retained:true};
    await save("canvas-page-transport-result",result);
    console.log("CANVAS_PAGE_TRANSPORT_PASS",JSON.stringify(result));return result;
  }finally{for(const client of clients)await client.close().catch(()=>{});}
}
