import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {join} from "node:path";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

/** Actual native composer, original memory tools and real Jazz persistence.
 * Only model transport is scripted. No model or service credentials used. */
export async function nativeMemoryProof({owner,viewer,board,origin,api,authorize,connect,success,save,evidence}){
  const page=owner.page,other=viewer.page,options={timeout:30000};
  const endpoint="https://api.openai.com/v1/chat/completions",url=id=>origin+"/boards/"+id;
  const path=(id,accountId)=>"assistant/memory?board_id="+id+"&expected_account_id="+accountId;
  const own=owner.identity.accountId,view=viewer.identity.accountId;
  const read=async(p,id=board,account=own)=>{const r=await api(p,path(id,account));assert.equal(r.status,200);return r.body;};
  const configure=async p=>{
    await p.getByRole("button",{name:"Model settings",exact:true}).click();
    await p.getByLabel("Model ID",{exact:true}).fill("memory-fixture");
    await p.getByLabel("Provider API key").fill("synthetic-test-key");
    await p.getByRole("button",{name:"Done",exact:true}).click();
    await expect(p.getByLabel("Ask this board")).toBeEnabled(options);
  };
  const full=async p=>{
    const button=p.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true});
    const memory=p.getByRole("button",{name:"Agent memory",exact:true});
    await expect(button.or(memory).first()).toBeVisible(options);
    if(await button.isVisible())await button.click();
    await expect(memory).toBeVisible(options);
  };
  const run=async(p,question,answer,steps)=>{
    let index=0;
    const handler=async route=>{
      const model=route.request().postDataJSON();
      if(await fulfillContextSummary(route,model))return;
      assert.ok(model.tools.some(t=>t.function.name==="recall_memory"));
      assert.ok(!JSON.stringify(model.messages).includes("synthetic-test-key"));
      assert.ok(index<steps.length,"unexpected memory model turn");
      const next=await steps[index++](model);
      const delta=next?{tool_calls:[{index:0,id:"memory-"+index,type:"function",function:{name:next[0],arguments:JSON.stringify(next[1])}}]}:{content:answer};
      await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
    };
    await p.route(endpoint,handler);
    try{
      await p.getByLabel("Ask this board").fill(question);
      await p.getByRole("button",{name:"Send",exact:true}).click();
      await expect(p.getByRole("log")).toContainText(answer,options);
      assert.equal(index,steps.length);
      await expect(p.getByRole("button",{name:"Send",exact:true})).toBeDisabled(options);
    }finally{await p.unroute(endpoint,handler)}
  };
  const result=m=>JSON.parse(m.messages.at(-1).content);
  const title="Board memory fixture",globalTitle="Global memory fixture",summary="Only retrieval summary",globalSummary="Global retrieval summary";
  let boardFact,globalFact;
  const boardFields={scope:"board",kind:"project",title,summary,body:"Original private board fact"};
  const globalFields={scope:"global",kind:"feedback",title:globalTitle,summary:globalSummary,body:"Original private global fact"};
  await navigateStyled(page,url(board));await configure(page);await full(page);
  await run(page,"Remember the board and global facts","Memory facts saved.",[
    ()=>["save_memory",boardFields],
    m=>{const r=result(m);assert.equal(r.ok,true);boardFact=r.id;return ["save_memory",globalFields];},
    m=>{const r=result(m);assert.equal(r.ok,true);globalFact=r.id;return ["recall_memory",{}];},
    m=>{const r=result(m);assert.deepEqual(r.results.map(x=>x.id).sort(),[boardFact,globalFact].sort());return null;}
  ]);
  const saved=await read(page);
  assert.equal(saved.board.version,1);assert.equal(saved.global.version,1);
  assert.deepEqual(saved.board.records.map(x=>x.id),[boardFact]);
  assert.deepEqual(saved.global.records.map(x=>x.id),[globalFact]);
  const memoryButton=page.getByRole("button",{name:"Agent memory",exact:true});
  await memoryButton.click();
  const popover=page.locator('[data-slot="popover-content"]').filter({has:page.getByText("Memory",{exact:true})});
  await expect(popover.getByText(title,{exact:true})).toBeVisible(options);
  await expect(popover.getByText(globalTitle,{exact:true})).toBeVisible(options);
  await expect(popover.getByText(summary,{exact:true})).toBeVisible(options);
  await page.screenshot({path:join(evidence,"diagnostics","private-memory-owner.png"),animations:"disabled"});
  await page.keyboard.press("Escape");
  const second=await api(page,"boards",{title:"Independent memory scope"});
  assert.equal(second.status,201);const secondId=second.body.board_id;
  assert.deepEqual((await read(page,secondId)).board,{version:0,records:[]});
  assert.deepEqual((await read(page,secondId)).global,saved.global);
  await navigateStyled(page,url(secondId));await configure(page);await full(page);
  await run(page,"Recall memories on the second board","Global memory recalled.",[
    m=>{
      const system=m.messages.filter(x=>x.role==="system").map(x=>x.content).join("\n");
      assert.ok(system.includes(globalTitle));assert.ok(!system.includes(title));assert.ok(!system.includes(globalFields.body));
      return ["recall_memory",{}];
    },
    m=>{const r=result(m);assert.deepEqual(r.results.map(x=>x.id),[globalFact]);return ["delete_memory",{id:boardFact}];},
    m=>{assert.equal(result(m).ok,false);return null;}
  ]);
  assert.deepEqual(await read(page),saved);
  const invite=await api(page,"invite",{board_id:board,role:"viewer"});
  assert.equal(invite.status,201);
  assert.equal((await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  assert.equal((await api(other,path(board,own))).status,403);
  const empty=await read(other,board,view);
  assert.deepEqual(empty.board,{version:0,records:[]});assert.deepEqual(empty.global,{version:0,records:[]});
  const reader=await connect(await authorize(viewer,board,"board:read","Private memory isolation"));
  const names=(await reader.listTools()).tools.map(t=>t.name);
  for(const name of ["save_memory","update_memory","delete_memory","recall_memory"])assert.ok(!names.includes(name));
  await reader.close();
  await navigateStyled(other,url(board));await configure(other);await full(other);
  await run(other,"Recall private facts","No private facts.",[
    m=>{const system=m.messages.filter(x=>x.role==="system").map(x=>x.content).join("\n");assert.ok(!system.includes(title)&&!system.includes(globalTitle));return ["recall_memory",{}];},
    m=>{assert.deepEqual(result(m).results,[]);return null;}
  ]);
  await navigateStyled(page,url(board));await configure(page);await full(page);
  await run(page,"Correct the board fact and forget the global fact","Memory correction and deletion complete.",[
    m=>{
      const system=m.messages.filter(x=>x.role==="system").map(x=>x.content).join("\n");
      assert.ok(system.includes(title)&&system.includes(globalTitle));
      assert.ok(!system.includes(boardFields.body)&&!system.includes(globalFields.body));
      return ["update_memory",{id:boardFact,summary:"Corrected retrieval summary",body:"Corrected private board fact"}];
    },
    m=>{assert.equal(result(m).ok,true);return ["delete_memory",{id:globalFact}];},
    m=>{assert.equal(result(m).ok,true);return ["recall_memory",{}];},
    m=>{const r=result(m);assert.equal(r.results.length,1);assert.equal(r.results[0].id,boardFact);assert.equal(r.results[0].body,"Corrected private board fact");return null;}
  ]);
  const final=await read(page);
  assert.equal(final.board.version,2);assert.equal(final.board.records[0].createdAt,saved.board.records[0].createdAt);
  assert.equal(final.global.version,2);assert.deepEqual(final.global.records,[]);
  assert.deepEqual(await read(other,board,view),empty);
  await navigateStyled(page,url(board));await full(page);
  await page.getByRole("button",{name:"Agent memory",exact:true}).click();
  await expect(popover.getByText("Corrected retrieval summary",{exact:true})).toBeVisible(options);
  await expect(popover.getByText(globalTitle,{exact:true})).toHaveCount(0,options);
  await page.screenshot({path:join(evidence,"diagnostics","private-memory-after-reload.png"),animations:"disabled"});
  await save("private-memory-result",{boardScope:true,globalScope:true,originalTools:true,originalViewer:true,correction:true,deletion:true,accountIsolation:true,foreignBoardIsolation:true,mcpExcluded:true,reload:true,liveProvider:false,boardVersion:2,globalVersion:2});
  console.log("NATIVE_PRIVATE_MEMORY_PASS");
}
