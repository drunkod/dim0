import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

const provider="https://api.openai.com/v1/chat/completions";
export async function canonicalCompatibilityProof({page,viewer,board,reader,success,call,nativeTools,client,api}){
  const folder=await call("create_folder",{id:randomUUID(),title:"Compatibility folder",x:2400,y:0});
  const first={text:"Canonical compatibility MCP root",request_id:randomUUID()};
  const mcp=await call("create_note",first);
  const get=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  const root=await get(mcp.note_id);
  assert.equal(root.version,1);assert.equal(root.payload.content.markdown,first.text);
  assert.deepEqual(root.payload.properties.nodeSize.size,{width:240,height:150});
  assert.equal(root.payload.style.backgroundColor,"#fff1b6");
  assert.deepEqual(await call("create_note",first),mcp);
  const command={text:"Canonical compatibility native folder",request_id:randomUUID(),parent_id:folder.id};
  const foreign=await client.callTool({name:"read_board",arguments:{board_id:randomUUID()}});
  assert.equal(foreign.isError,true);assert.match(foreign.content[0].text,/BOARD_ACCESS_DENIED/);
  const nativeRead=()=>api(page,"board?board_id="+board).then(r=>{assert.equal(r.status,200);return r.body});
  const externalRead=()=>reader.callTool({name:"read_board",arguments:{board_id:board}}).then(success);
  const codeId=randomUUID();
  const codePayload={...root.payload,id:codeId,label:{markdown:"Existing Code Sandbox"},content:{markdown:"print(1)"},
    style:{...root.payload.style,type:"code-sandbox"},
    properties:{...root.payload.properties,programmingLanguage:{type:"text",text:"python"},nodePosition:{type:"position",position:{x:2600,y:300}}}};
  const createdCode=await call("create_canvas_entity",{kind:"node",payload:codePayload});
  assert.equal(createdCode.id,codeId);assert.equal(createdCode.version,1);
  const existing=await get(codeId);
  assert.equal(existing.version,1);assert.deepEqual(existing.payload,codePayload);
  const codeEdit={entity_id:codeId,expected_version:1,request_id:randomUUID(),patch:{code_source:"console.log(2)\n",code_language:"javascript"}};
  let turn=0,nativeCreated,before,after,codeReceipt;
  const tool=(name,args)=>({tool_calls:[{index:0,id:"compat-"+turn,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  await page.bringToFront();
  try{
    await page.unroute(provider);
    await page.route(provider,async route=>{
      const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
      assert.deepEqual(body.tools.map(t=>t.function.name).sort(),nativeTools);
      const last=()=>JSON.parse(body.messages.at(-1).content);
      let delta;
      if(turn===0)delta=tool("create_note",command);
      else if(turn===1){
        nativeCreated=last();
        assert.equal(nativeCreated.board_id,board);
        assert.equal((await get(nativeCreated.note_id)).payload.parentId,folder.id);
        assert.deepEqual(await call("create_note",command),nativeCreated);
        const conflict=await client.callTool({name:"create_note",arguments:{board_id:board,...command,text:"changed"}});
        assert.equal(conflict.isError,true);assert.match(conflict.content[0].text,/REQUEST_ID_CONFLICT/);
        delta=tool("read_board",{});
      }else if(turn===2){
        before=last();assert.deepEqual(before,await nativeRead());assert.deepEqual(before,await externalRead());
        const a=before.notes.find(n=>n.id===mcp.note_id),b=before.notes.find(n=>n.id===nativeCreated.note_id);
        assert.equal(a.text,first.text);assert.equal(b.text,command.text);
        assert.ok(a.author_id);assert.equal(a.author_id,b.author_id);
        assert.ok(!before.notes.some(n=>n.id===codeId));
        delta=tool("edit_note",{entity_id:mcp.note_id,expected_version:1,request_id:randomUUID(),markdown:"Edited canonical compatibility note"});
      }else if(turn===3){
        assert.equal(last().version,2);
        assert.equal((await get(mcp.note_id)).payload.content.markdown,"Edited canonical compatibility note");
        delta=tool("read_board",{});
      }else if(turn===4){
        after=last();assert.deepEqual(after,await externalRead());
        assert.deepEqual(after.notes.find(n=>n.id===mcp.note_id),{...before.notes.find(n=>n.id===mcp.note_id),text:"Edited canonical compatibility note"});
        delta=tool("format_canvas_entity",codeEdit);
      }else if(turn===5){
        codeReceipt=last();assert.equal(codeReceipt.entities[0].version,2);
        const row=await get(codeId);
        assert.deepEqual(row.payload,{...existing.payload,version:2,content:{markdown:codeEdit.patch.code_source},properties:{...existing.payload.properties,programmingLanguage:{type:"text",text:"javascript"}}});
        assert.deepEqual(await call("format_canvas_entity",codeEdit),{...codeReceipt,replayed:true});
        const stale=await client.callTool({name:"format_canvas_entity",arguments:{board_id:board,...codeEdit,request_id:randomUUID()}});
        assert.equal(stale.isError,true);assert.match(stale.content[0].text,/VERSION_CONFLICT/);
        delta={content:"Canonical compatibility and existing code editing complete."};
      }else throw Error("Unexpected compatibility turn");
      turn++;
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await page.getByLabel("Ask this board").fill("Create a compatibility note and update the existing code source and language without executing it.");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText("Canonical compatibility and existing code editing complete.",{timeout:30000});
    assert.equal(turn,6);
    assert.deepEqual(await externalRead(),after);
    const viewerWrite=await api(viewer.page,"note",{board_id:board,text:"Forbidden",request_id:randomUUID()});
    assert.equal(viewerWrite.status,403);
    assert.ok(!(await reader.listTools()).tools.some(t=>t.name==="create_note"));
    assert.deepEqual(await api(viewer.page,"board?board_id="+board),{status:200,body:after});
    console.log("WAVE146_CANONICAL_COMPATIBILITY_BROWSER_PASS",JSON.stringify({nativeMcpCreate:true,nested:true,exactReplay:true,changedDenied:true,canonicalRead:true,originalAuthor:true,typedEditVisible:true,independentViewer:true,viewerDenied:true,foreignDenied:true,codeSourceLanguage:true,codeReplay:true,executed:false,scriptedProvider:true}));
  }finally{await page.unroute(provider).catch(()=>{});}
}
