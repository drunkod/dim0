import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
const provider="https://api.openai.com/v1/chat/completions";
export async function rawOutcomeProof({page,viewer,board,reader,success,call,nativeTools,client,api}){
  const folder=await call("create_folder",{id:randomUUID(),title:"Code parity folder",x:2800,y:0});
  const get=id=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
  const code={id:randomUUID(),title:"Typed Code Sandbox",source:"print('stored only')\n",x:100,y:120,parent_id:folder.id,request_id:randomUUID()};
  const external={...code,id:randomUUID(),language:"javascript",source:"console.log('stored only')\n",request_id:randomUUID()};
  const externalReceipt=await call("create_code_sandbox",external);
  assert.equal(externalReceipt.entities[0].id,external.id);
  const externalRow=await get(external.id);
  assert.equal(externalRow.payload.style.type,"code-sandbox");
  assert.equal(externalRow.payload.properties.programmingLanguage.text,"javascript");
  const miniId=randomUUID();
  const legacy={...externalRow.payload,id:miniId,parentId:folder.id,label:{markdown:"Existing legacy mini-app"},
    content:{markdown:"function Widget(){return <div>old</div>}"},
    style:{...externalRow.payload.style,type:"mini-app",fontFamily:"sans-serif"}};
  await call("create_canvas_entity",{kind:"node",payload:legacy});
  const old=await get(miniId);
  const edit={entity_id:miniId,expected_version:1,request_id:randomUUID(),mini_app_source:"const Widget = (): JSX.Element => <div>updated</div>\n"};
  let turn=0,receipt,edited;
  const tool=(name,args)=>({tool_calls:[{index:0,id:"wave147-"+turn,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  await page.bringToFront();
  try{
    await page.unroute(provider);
    await page.route(provider,async route=>{
      const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
      assert.deepEqual(body.tools.map(t=>t.function.name).sort(),nativeTools);
      const last=()=>JSON.parse(body.messages.at(-1).content);
      let delta;
      if(turn===0)delta=tool("create_code_sandbox",code);
      else if(turn===1){
        receipt=last();assert.equal(receipt.entities[0].id,code.id);assert.equal(receipt.entities[0].version,1);
        const row=await get(code.id);
        assert.equal(row.payload.parentId,folder.id);assert.equal(row.payload.content.markdown,code.source);
        assert.equal(row.payload.properties.programmingLanguage.text,"python");
        assert.deepEqual(row.payload.properties.nodeSize.size,{width:560,height:360});
        assert.deepEqual(await call("create_code_sandbox",code),{...receipt,replayed:true});
        const changed=await client.callTool({name:"create_code_sandbox",arguments:{board_id:board,...code,source:"changed"}});
        assert.equal(changed.isError,true);assert.match(changed.content[0].text,/REQUEST_ID_CONFLICT/);
        delta=tool("edit_note",edit);
      }else if(turn===2){
        edited=last();assert.equal(edited.version,2);
        assert.deepEqual((await get(miniId)).payload,{...old.payload,version:2,content:{...old.payload.content,markdown:edit.mini_app_source}});
        const peer={entity_id:miniId,expected_version:1,request_id:edit.request_id,field_patch:{mini_app_source:edit.mini_app_source}};
        assert.deepEqual(await call("patch_canvas_entity",peer),{...edited,replayed:true});
        const bad=await client.callTool({name:"patch_canvas_entity",arguments:{board_id:board,...peer,expected_version:2,request_id:randomUUID(),field_patch:{mini_app_source:"const x=1"}}});
        assert.equal(bad.isError,true);assert.match(bad.content[0].text,/MINI_APP_SOURCE_INVALID/);
        assert.equal((await get(miniId)).version,2);
        delta={content:"Typed code creation and legacy mini-app editing complete."};
      }else throw Error("Unexpected Wave147 turn");
      turn++;
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    });
    await page.getByLabel("Ask this board").fill("Create a persisted code note and edit the existing mini-app source, without executing code.");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText("Typed code creation and legacy mini-app editing complete.",{timeout:30000});
    assert.equal(turn,3);
    const denied=await api(viewer.page,"canvas/create-code-sandbox",{board_id:board,...code,id:randomUUID(),request_id:randomUUID()});
    assert.equal(denied.status,403);
    assert.ok(!(await reader.listTools()).tools.some(t=>t.name==="create_code_sandbox"));
    assert.deepEqual(await get(external.id),externalRow);
    console.log("WAVE147_RAW_OUTCOME_BROWSER_PASS",JSON.stringify({codeNativeMcp:true,defaultLanguage:true,nested:true,exactReplay:true,changedDenied:true,miniAppExistingOnly:true,miniAppExactReplay:true,invalidDenied:true,independentViewer:true,viewerWriteDenied:true,executed:false,scriptedProvider:true}));
  }finally{await page.unroute(provider).catch(()=>{});}
}
