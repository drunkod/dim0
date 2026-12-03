import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {pause,geometry,startCameraTrace,cameraTrace,cameraEqual,snapshot} from "./canvas-generation-proof.mjs";

/** Real delayed iframe content, both arrival orders, authorized resize, and title editing during generation. */
export async function canvasCaptionArrivalProof({board,origin,owner,api,authorize,connect,success,save,evidence,diagnostics}){
  const page=owner.page,captionBoard=board,captionUrl=origin+"/boards/"+board;
  const shots=join(evidence,"diagnostics"),trace=[];
  const fit=()=>page.getByRole("button",{name:/Fit board|Показать всю доску/});
  const client2=await connect(await authorize(owner,board,"board:read board:write","Caption layout fixture"));
  const call2=(name,args)=>client2.callTool({name,arguments:{board_id:board,...args}}).then(success);
  try{
    const captions=JSON.parse(await readFile(new URL("./canvas-caption-fixture.json",import.meta.url),"utf8")).entities;
    for(const entity of captions){
      const p=entity.payload;
      // Preserve the original spacing while positioning the fixture in the
      // initial 100% viewport so iframes really mount before their neighbors.
      entity.payload={...p,id:randomUUID(),graphUid:captionBoard,properties:{...p.properties,
        nodePosition:{type:"position",position:{x:p.properties.nodePosition.position.x+180,y:p.properties.nodePosition.position.y-1300}}}};
    }
    const [left,right]=["service-C01","service-C02"].map(key=>captions.find(e=>e.key===key));
    const [leftTag,rightTag]=["tag-C11","tag-C12"].map(key=>captions.find(e=>e.key===key));
    async function create(entity){
      const result=await call2("create_canvas_entity",{kind:entity.kind,payload:entity.payload});
      assert.equal(result.id,entity.payload.id);
    }
    async function record(entity){
      return (await snapshot(page,api,captionBoard)).find(r=>r.id===entity.payload.id);
    }
    const titleFor=e=>page.getByRole("button",{name:e.payload.label.markdown,exact:true});
    async function checkCaption(entity){
      const title=titleFor(entity);
      await expect(title).toBeVisible({timeout:30000});
      await expect(title).toHaveAttribute("title",entity.payload.label.markdown);
      const bounds=await title.evaluate(el=>{
        const host=el.closest("[data-canvas-host]");
        let card=el.parentElement;
        while(card&&card.parentElement!==host.children[1])card=card.parentElement;
        const t=el.getBoundingClientRect(),c=card.getBoundingClientRect();
        return {titleTop:t.top,titleBottom:t.bottom,cardTop:c.top,cardBottom:c.bottom,titleLeft:t.left,titleRight:t.right,cardLeft:c.left,cardRight:c.right};
      });
      assert.ok(bounds.titleTop>=bounds.cardTop-1&&bounds.titleBottom<=bounds.cardBottom+1&&bounds.titleLeft>=bounds.cardLeft-1&&bounds.titleRight<=bounds.cardRight+1,JSON.stringify(bounds));
    }
    async function iframeFor(entity){
      const card=titleFor(entity).locator("xpath=../../..");
      const iframe=card.locator('iframe[data-testid="mini-app-iframe"]');
      await expect(iframe).toBeVisible({timeout:30000});
      return iframe;
    }
    async function waitForTallContent(entity){
      const frame=await iframeFor(entity);
      const body=frame.contentFrame().getByText("Delayed height fixture",{exact:true});
      await expect(body).toBeVisible({timeout:30000});
      await expect.poll(()=>body.evaluate(el=>Math.round(el.getBoundingClientRect().height)),{timeout:30000}).toBeGreaterThanOrEqual(700);
      assert.ok(await body.evaluate(()=>document.documentElement.scrollHeight>innerHeight),"overflow must scroll inside the iframe");
    }
    await page.setViewportSize({width:1192,height:756});
    await navigateStyled(page,captionUrl);
    await expect(fit()).toBeVisible();
    // C01 FIRST, board already open. Its iframe really reports tall content
    // before C11 even exists. No generation bracket is needed to reserve size.
    await create(left);
    await checkCaption(left);
    await waitForTallContent(left);
    const leftBefore=await record(left);
    assert.deepEqual(leftBefore.payload.properties.nodeSize,left.payload.properties.nodeSize);
    assert.equal(leftBefore.payload.properties.nodeSize.size.height,284);
    assert.equal(leftBefore.version,1,"passive iframe must not write geometry");
    assert.equal((await snapshot(page,api,captionBoard)).length,1);
    await page.screenshot({path:join(shots,"caption-before-neighbor.png")});
    // Deliberate user-authorized resize via the native authenticated canvas
    // endpoint: reserve the new authored size, not the original 284px.
    const manuallySized={...leftBefore.payload,properties:{...leftBefore.payload.properties,
      nodeSize:{type:"size",size:{...leftBefore.payload.properties.nodeSize.size,height:298}}}};
    const resizeReply=await api(page,"canvas/update",{board_id:captionBoard,entity_id:leftBefore.id,expected_version:leftBefore.version,payload:manuallySized});
    assert.equal(resizeReply.status,200);
    await pause(1800);
    const manualRecord=await record(left);
    assert.equal(manualRecord.payload.properties.nodeSize.size.height,298);
    assert.equal(manualRecord.version,leftBefore.version+1);
    // The remaining entities are a separate declared generation. Edit the
    // existing C01 title after its first write, while C11/C02 are still absent.
    const gen=randomUUID();
    await call2("canvas_generation",{generation_id:gen,phase:"begin",entity_ids:[rightTag,leftTag,right].map(e=>e.payload.id)});
    await startCameraTrace(page);
    await create(rightTag);
    await pause(600);
    await titleFor(left).click();
    const editor=page.locator("[data-canvas-host] input").filter({visible:true});
    await expect(editor).toHaveCount(1,{timeout:10000});
    await editor.fill("Uncommitted caption draft");
    const editCamera=await geometry(page);
    const atEdit=(await cameraTrace(page)).length;
    await create(leftTag); // reverse arrival: neighbor after tall C01
    await pause(450);
    await create(right); // forward arrival: neighbor existed before C02
    await pause(450);
    await call2("canvas_generation",{generation_id:gen,phase:"complete"});
    await pause(2000);
    assert.ok(cameraEqual(await geometry(page),editCamera));
    assert.equal((await cameraTrace(page)).length,atEdit,"automatic camera moved after editing began");
    await expect(editor).toBeVisible();
    await expect(editor).toHaveValue("Uncommitted caption draft");
    await editor.press("Escape");
    assert.equal((await record(left)).payload.label.markdown,left.payload.label.markdown);
    trace.push({label:"editing-during-generation",camera:await cameraTrace(page)});
    await fit().click();
    await checkCaption(left);await checkCaption(right);
    await waitForTallContent(right);
    await pause(350);
    const rows=await snapshot(page,api,captionBoard);
    for(const [entity,tag] of [[left,leftTag],[right,rightTag]]){
      const current=rows.find(r=>r.id===entity.payload.id),neighbor=rows.find(r=>r.id===tag.payload.id);
      const pos=current.payload.properties.nodePosition.position;
      const gap=neighbor.payload.properties.nodePosition.position.y-pos.y-current.payload.properties.nodeSize.size.height;
      assert.deepEqual(current.payload.properties.nodePosition,entity.payload.properties.nodePosition);
      assert.ok(gap>=12-0.01,JSON.stringify({key:entity.key,gap}));
      assert.equal(current.version,entity===left?manualRecord.version:1);
      assert.deepEqual(neighbor.payload,tag.payload);
      trace.push({label:"reserved-caption",key:entity.key,gap,height:current.payload.properties.nodeSize.size.height,version:current.version});
    }
    assert.equal((await record(left)).payload.properties.nodeSize.size.height,298);
    assert.equal((await record(right)).payload.properties.nodeSize.size.height,284);
    await page.screenshot({path:join(shots,"captions-after-both-arrival-orders.png")});
    await save("canvas-caption-arrival-result",{passed:true,trace,authoredSizes:[298,284],editingPreserved:true});
    console.log("CANVAS_CAPTION_REVERSE_PASS");
    return {left,trace};
  }finally{await client2.close();}
}
