import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {pause,geometry,startCameraTrace,cameraTrace,cameraEqual,inside} from "./canvas-generation-proof.mjs";

/** Delay a genuine partial snapshot until after the terminal snapshot, then gate fresh reads. */
export async function canvasViewerOrderProof({board,origin,owner,viewer:viewerAccount,left,api,authorize,connect,success,save,evidence,diagnostics}){
  const page=owner.page,captionBoard=board,captionUrl=origin+"/boards/"+board;
  const shots=join(evidence,"diagnostics"),trace=[];
  const client2=await connect(await authorize(owner,board,"board:read board:write","Viewer ordering fixture"));
  const call2=(name,args)=>client2.callTool({name,arguments:{board_id:board,...args}}).then(success);
  async function create(entity){
    const result=await call2("create_canvas_entity",{kind:entity.kind,payload:entity.payload});
    assert.equal(result.id,entity.payload.id);
  }
  try{
    await diagnostics.step(viewerAccount.page,"independent Viewer: deliver held partial response after terminal snapshot",null,async()=>{
      assert.notEqual(viewerAccount.identity.accountId,owner.identity.accountId);
      const viewer=viewerAccount.page;
      const invite=await api(page,"invite",{board_id:captionBoard,role:"viewer"});
      assert.equal(invite.status,201);
      const joined=await api(viewer,"join",{board_id:captionBoard,
        token:new URL(invite.body.invite_url).searchParams.get("invite")});
      assert.equal(joined.status,200);
      await viewer.setViewportSize({width:1192,height:756});
      await navigateStyled(viewer,captionUrl);
      await expect(viewer.getByText("Read-only",{exact:true})).toBeVisible({timeout:30000});
      await expect(viewer.getByRole("button",{name:left.payload.label.markdown,exact:true})).toBeVisible({timeout:30000});
      await pause(500);
      const before=await geometry(viewer);
      const makeCard=(name,x)=>({kind:"node",payload:{...left.payload,id:randomUUID(),
        label:{markdown:name},content:{markdown:""},
        properties:{...left.payload.properties,nodePosition:{type:"position",position:{x,y:158}}}}});
      const a=makeCard("Viewer race A",910),b=makeCard("Viewer race B",1480);
      const id=randomUUID();
      const generationArgs={generation_id:id,entity_ids:[a.payload.id,b.payload.id]};
      // Use one context-level router, ahead of the existing catch-all. The
      // request stays owned by a single handler even during page-route teardown.
      const endpoint=url=>url.origin===origin&&url.pathname==="/patchboard-private/api/canvas"&&url.searchParams.get("board_id")===captionBoard;
      let held,terminal,lateDelivered=false,terminalDelivered=false;
      let releasePartial,releaseFresh;
      const partialGate=new Promise(resolve=>{releasePartial=resolve;});
      const freshGate=new Promise(resolve=>{releaseFresh=resolve;});
      let draining=false;
      const active=new Set();
      const handle=async route=>{
        if(route.request().method()!=="GET")return route.fallback();
        // Hold subsequent polls before any upstream read, then let the original
        // context transport resume them once the ordering assertions are done.
        if(terminalDelivered){await freshGate;return route.fallback();}
        const reply=await route.fetch();
        if(reply.status()!==200){await route.fulfill({response:reply});return;}
        const body=await reply.json();
        const has=entity=>body.entities.some(row=>row.id===entity.payload.id);
        if(!held&&body.generation.active&&has(a)&&!has(b)){
          held={revision:body.generation.revision,active:body.generation.active,entities:body.entities.length};
          await partialGate;
          await route.fulfill({response:reply});
          lateDelivered=true;
          return;
        }
        // Freeze subsequent reads after delivery of the terminal response.
        // No poll can repair the scene before we inspect the late response.
        if(terminalDelivered){await freshGate;return route.fallback();}
        if(!body.generation.active&&has(a)&&has(b)){
          terminal={revision:body.generation.revision,active:body.generation.active,entities:body.entities.length};
          terminalDelivered=true;
        }
        await route.fulfill({response:reply});
      };
      const handler=route=>{
        if(draining)return route.fallback();
        const task=handle(route);
        active.add(task);
        return task.finally(()=>active.delete(task));
      };
      await viewerAccount.context.route(endpoint,handler);
      try{
        await startCameraTrace(viewer);
        await call2("canvas_generation",{...generationArgs,phase:"begin"});
        await create(a);
        await expect.poll(()=>!!held,{timeout:30000,message:"capture genuine partial REST response"}).toBe(true);
        assert.equal(held.active,true);
        await create(b);
        await call2("canvas_generation",{generation_id:id,phase:"complete"});
        await expect.poll(()=>terminalDelivered,{timeout:30000,message:"terminal response while partial is held"}).toBe(true);
        assert.ok(terminal.revision>held.revision);
        const title=viewer.getByRole("button",{name:b.payload.label.markdown,exact:true});
        await expect(title).toBeVisible({timeout:30000});
        await expect.poll(async()=>{
          const g=await geometry(viewer);
          return g.z<before.z&&inside(g,a.payload)&&inside(g,b.payload);
        },{timeout:30000}).toBe(true);
        const committed=await geometry(viewer);
        releasePartial();
        await expect.poll(()=>lateDelivered,{timeout:10000}).toBe(true);
        await pause(650);
        await expect(title).toBeVisible();
        assert.ok(cameraEqual(await geometry(viewer),committed),"late partial response moved Viewer camera");
        // Resize while all fresh reads remain gated. If the delayed partial
        // response reactivated the barrier, the overview would not refit.
        await viewer.setViewportSize({width:900,height:756});
        await expect.poll(async()=>{
          const g=await geometry(viewer);
          return g.z<committed.z&&inside(g,a.payload)&&inside(g,b.payload);
        },{timeout:10000,message:"inactive generation permits automatic resize fit"}).toBe(true);
        await expect(title).toBeVisible();
        const after=await geometry(viewer);
        trace.push({label:"viewer-out-of-order-response",held,terminal,lateDelivered,
          before,committed,after,camera:await cameraTrace(viewer),role:"viewer"});
        await viewer.screenshot({path:join(shots,"viewer-after-late-response.png")});
        await save("canvas-viewer-order-result",{passed:true,held,terminal,lateDelivered,before,committed,after,trace});
        console.log("CANVAS_VIEWER_ORDER_PASS",JSON.stringify({held,terminal,lateDelivered,committed,after}));
      }finally{
        // Do not remove interception while any held response is still owned.
        // New requests pass through the existing context catch-all immediately.
        draining=true;
        releasePartial();releaseFresh();
        await Promise.all([...active]);
        await viewerAccount.context.unroute(endpoint,handler);
      }
    });
  }finally{await client2.close();}
}
