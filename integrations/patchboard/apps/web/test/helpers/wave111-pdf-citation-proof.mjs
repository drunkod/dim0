import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";
import {pdfFixtures} from "../../../server/test/helpers/wave111-ocr-fixture.mjs";

export async function wave111PdfCitationProof({owner,viewer,board,origin,api,authorize,connect,success,save,uploaded}){
  const page=owner.page,other=viewer.page,opt={timeout:30000},url=origin+"/boards/"+board;
  const [initial,replacement]=pdfFixtures;
  const provider="https://api.openai.com/v1/chat/completions";
  let reader,handler,modelError,turn=0;
  try{
    assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
    const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
    assert.equal((await api(other,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
    reader=await connect(await authorize(viewer,board,"board:read","Wave111 PDF Viewer"));
    const names=(await reader.listTools()).tools.map(t=>t.name);
    assert.ok(names.includes("doc_search"));assert.ok(!names.includes("write_document"));
    const search=query=>reader.callTool({name:"doc_search",arguments:{board_id:board,query}}).then(success);
    const rest=async(query,target=other)=>{const r=await api(target,"canvas/doc-search",{board_id:board,query});assert.equal(r.status,200);return r.body};
    await navigateStyled(page,url);await navigateStyled(other,url);
    assert.deepEqual(await search(replacement.query),uploaded.citation);assert.deepEqual(await rest(replacement.query),uploaded.citation);
    assert.deepEqual((await search(initial.query)).results,[]);assert.deepEqual((await rest(initial.query)).results,[]);
    const entity=await reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:uploaded.second.id}}).then(success);
    assert.equal(entity.version,2);assert.equal(entity.payload.type,"document");
    const fromViewer=await api(other,"canvas/entity?board_id="+board+"&entity_id="+entity.id);
    assert.equal(fromViewer.status,200);assert.deepEqual(fromViewer.body,entity);
    const expand=page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true});
    if(await expand.isVisible())await expand.click();
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-test-key");
    await page.getByRole("button",{name:"Done",exact:true}).click();
    const answer=replacement.phrase+" "+replacement.title+" (page 2, "+uploaded.hit.chunkId+").";
    handler=async route=>{
      try{
        const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
        assert.ok(body.tools.some(tool=>tool.function.name==="doc_search"));
        let delta;
        if(turn===0)delta={tool_calls:[{index:0,id:"wave111-pdf-read",type:"function",function:{name:"doc_search",arguments:JSON.stringify({query:replacement.query})}}]};
        else if(turn===1){assert.deepEqual(JSON.parse(body.messages.at(-1).content),uploaded.citation);delta={content:answer}}
        else throw Error("Unexpected model turn");
        turn++;
        await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
      }catch(error){modelError=error;await route.abort().catch(()=>{})}
    };
    await page.route(provider,handler);
    const input=page.getByLabel("Ask this board");await expect(input).toBeEnabled(opt);await input.fill("Find the emerald observatory passage and cite its page.");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect.poll(()=>turn===2||!!modelError,opt).toBe(true);if(modelError)throw modelError;
    await expect(page.getByRole("log")).toContainText(answer,opt);
    assert.deepEqual(await search(replacement.query),uploaded.citation);
    const removed=await api(page,"canvas/delete",{board_id:board,entity_id:entity.id,expected_version:2});assert.equal(removed.status,200);
    assert.deepEqual((await search(replacement.query)).results,[]);assert.deepEqual((await rest(replacement.query)).results,[]);
    assert.deepEqual((await rest(replacement.query,page)).results,[]);
    const after=await api(other,"canvas?board_id="+board);assert.equal(after.status,200);assert.ok(!after.body.entities.some(r=>r.id===entity.id));
    await save("wave111-pdf-citation-result",{sameNativeMcpResults:true,independentViewer:true,reload:true,exactCitation:uploaded.hit,deleted:true,oldAndDeletedChunksAbsent:true,modelFixture:true});
    console.log("WAVE111_PDF_CITATION_PASS");
  }finally{if(handler)await page.unroute(provider,handler).catch(()=>{});await reader?.close().catch(()=>{})}
}
