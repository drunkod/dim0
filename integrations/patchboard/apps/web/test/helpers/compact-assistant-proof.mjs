import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function compactAssistantProof({owner,board,origin,authorize,connect,success,save,evidence,baseline=false}){
  const page=owner.page,url=origin+"/boards/"+board,opt={timeout:30000},results=[];
  const writer=await connect(await authorize(owner,board,"board:read board:write","Compact assistant overlap fixture"));
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  try{
    await call("write_note",{id:randomUUID(),title:"Overview alpha",markdown:"Overview alpha",note_type:"rectangle",x:-1400,y:-680});
    await call("write_note",{id:randomUUID(),title:"Overview beta",markdown:"Overview beta",note_type:"rectangle",x:1400,y:680});
    const before=(await call("list_canvas_entities",{limit:500})).entities;
    const cases=[
      {locale:"en",contents:"Board contents",disclaimer:"AI can make mistakes. Verify important details carefully.",fit:"Fit board",settings:"Model settings",open:"Open full chat",close:"Close",done:"Done",title:"Board assistant",ask:"Ask this board"},
      {locale:"ru",contents:"Содержимое доски",disclaimer:"ИИ может ошибаться. Проверяйте важную информацию.",fit:"Показать всю доску",settings:"Настройки модели",open:"Открыть полный чат",close:"Закрыть",done:"Готово",title:"Ассистент доски",ask:"Задать вопрос о доске"},
    ];
    const changeLocale=locale=>page.evaluate(async locale=>{
      const endpoint="/patchboard-private/api/account/preferences";
      const before=await fetch(endpoint).then(r=>r.json());
      if(before.locale===locale)return 200;
      return (await fetch(endpoint,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({locale,expected_version:before.version,request_id:crypto.randomUUID()})})).status;
    },locale);
    const island=page.locator('[data-coachmark="ai-island"]');
    for(const c of cases){
      await navigateStyled(page,url);assert.equal(await changeLocale(c.locale),200);
      for(const [width,height] of [[430,756],[1192,756]]){
        await page.setViewportSize({width,height});await navigateStyled(page,url);
        const summary=page.locator("summary").filter({hasText:c.contents});
        const disclaimer=island.getByText(c.disclaimer,{exact:true});
        await expect(island).toBeVisible(opt);await expect(disclaimer).toBeVisible(opt);
        await expect(island.getByLabel(c.ask,{exact:true})).toBeDisabled(opt);
        await page.getByRole("button",{name:c.fit,exact:true}).click();
        if(width===430)await expect(summary).toBeVisible(opt);
        const boxes=await page.evaluate(({disclaimerText,contentsText})=>{
          const island=document.querySelector('[data-coachmark="ai-island"]');
          const p=[...island.querySelectorAll("p")].find(el=>el.textContent.trim()===disclaimerText);
          const summary=[...document.querySelectorAll("summary")].find(el=>el.textContent.trim()===contentsText);
          const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
          const box=summary?rect(summary):null,disclaimer=rect(p),container=rect(island);
          const hit=box?document.elementFromPoint(box.x+box.w/2,box.y+box.h/2):null;
          return {disclaimer,container,parent:rect(island.parentElement),summary:box,hitSummary:!!summary&&(hit===summary||summary.contains(hit)),hitTag:hit?.tagName??null,
            overlap:!!box&&Math.min(disclaimer.right,box.right)>Math.max(disclaimer.x,box.x)&&Math.min(disclaimer.bottom,box.bottom)>Math.max(disclaimer.y,box.y)};
        },{disclaimerText:c.disclaimer,contentsText:c.contents});
        const label=(baseline?"before":"after")+"-"+c.locale+"-"+width;
        await page.screenshot({path:join(evidence,"diagnostics","compact-assistant-"+label+".png"),animations:"disabled"});
        let pointerOpened=null;
        if(width===430){
          assert.ok(boxes.summary);
          const b=boxes.summary;
          await page.mouse.click(b.x+b.w/2,b.y+b.h/2);
          pointerOpened=await summary.evaluate(el=>el.parentElement.open);
          if(!baseline){
            assert.equal(boxes.overlap,false,"disclaimer overlaps Board contents");
            assert.equal(boxes.hitSummary,true,"pointer is intercepted above Board contents");
            assert.equal(pointerOpened,true,"real pointer did not expand Board contents");
            await expect(summary.locator("..").getByText("Overview alpha",{exact:true})).toBeVisible(opt);
            await expect(summary.locator("..").getByText("Overview beta",{exact:true})).toBeVisible(opt);
            await page.screenshot({path:join(evidence,"diagnostics","compact-assistant-open-"+label+".png"),animations:"disabled"});
          }
          if(pointerOpened){await page.mouse.click(b.x+b.w/2,b.y+b.h/2);assert.equal(await summary.evaluate(el=>el.parentElement.open),false)}
        }else assert.ok(Math.abs(boxes.parent.bottom-boxes.container.bottom-4)<=2,"desktop placement changed");
        await island.getByRole("button",{name:c.settings,exact:true}).click();
        await expect(page.getByRole("dialog",{name:c.settings,exact:true})).toBeVisible(opt);
        await page.getByRole("button",{name:c.done,exact:true}).click();
        await expect(island).toBeVisible(opt);
        await island.getByRole("button",{name:c.open,exact:true}).click();
        const drawer=page.getByRole("dialog",{name:c.title,exact:true});
        await expect(drawer).toBeVisible(opt);
        await expect(drawer.getByRole("log")).toBeVisible(opt);
        // Visibility alone allows the entering transition's translated box.
        await expect.poll(async()=>{const r=await drawer.boundingBox();return r?Math.round(r.x+r.width):null},opt).toBe(width);
        const drawerBox=await drawer.boundingBox();assert.ok(drawerBox);
        assert.ok(Math.abs(drawerBox.width-(width===430?430:500))<=2);
        assert.ok(drawerBox.x>=-1&&drawerBox.x+drawerBox.width<=width+1);
        const close=drawer.getByRole("button",{name:c.close,exact:true});
        const hit=await close.evaluate(el=>{const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&(hit===el||el.contains(hit))});
        assert.equal(hit,true,"Settled drawer Close is not pointer reachable");
        await page.screenshot({path:join(evidence,"diagnostics","compact-drawer-settled-"+c.locale+"-"+width+".png"),animations:"disabled"});
        await close.click();
        await expect(island).toBeVisible(opt);
        results.push({locale:c.locale,width,height,boxes,pointerOpened,settingsAccessible:true,drawerAccessible:true,drawerWidth:drawerBox.width,drawerX:drawerBox.x,drawerRight:drawerBox.x+drawerBox.width,closePointerHit:true});
      }
    }
    assert.deepEqual((await call("list_canvas_entities",{limit:500})).entities,before);
    await save("compact-assistant-result",{baseline,results,canonicalUnchanged:true});
    console.log(baseline?"COMPACT_ASSISTANT_BASELINE":"COMPACT_ASSISTANT_PASS");
  }finally{await writer.close()}
}
