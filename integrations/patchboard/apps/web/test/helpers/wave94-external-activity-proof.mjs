import assert from "node:assert/strict";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {externalActivityClient} from "./wave94-external-activity-client.mjs";

const opt={timeout:30000},activeOpt={timeout:6000},prefix="/patchboard-private/api/";
const observe="Наблюдать за внешним MCP",back="Вернуться к ассистенту",unknown="Активность неизвестна — переподключение",activeText="Внешний MCP — применение изменений (1)";
const recentText=tool=>"Последняя наблюдаемая операция завершена — "+(tool==="create_canvas_entity"?"Создать объект доски":"Обновить объект доски");
const mode=p=>p.getByTestId("jazz-observation-mode"),status=p=>p.getByTestId("jazz-external-activity");
const toggle=(p,label)=>mode(p).getByRole("button",{name:label,exact:true});
const ask=p=>p.getByLabel("Задать вопрос о доске",{exact:true}),send=p=>p.getByRole("button",{name:"Отправить",exact:true});
const inside=(r,w,h)=>r&&r.x>=-1&&r.y>=-1&&r.x+r.width<=w+1&&r.y+r.height<=h+1;
const intersects=(a,b)=>a&&b&&Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>1;

function watch(page,board,identity,origin){
  const trace=[],requests=[],writes=[],errors=[],documents=[],presence=[];
  let epoch,seq=0;
  const request=r=>{
    const u=new URL(r.url());if(u.origin!==origin)return;
    if(r.isNavigationRequest()&&r.resourceType()==="document")documents.push(u.pathname);
    if(u.pathname===prefix+"agent-activity")requests.push({method:r.method(),board:u.searchParams.get("board_id")});
    if(r.method()==="POST"&&u.pathname===prefix+"canvas/presence"){
      try{assert.equal(r.postDataJSON().board_id,board);presence.push(board)}catch(e){errors.push(String(e))}return;
    }
    if(!["GET","HEAD","OPTIONS"].includes(r.method())&&(u.pathname.startsWith(prefix+"canvas")||u.pathname.startsWith(prefix+"assistant")))writes.push(u.pathname);
  };
  const response=r=>{
    if(new URL(r.url()).pathname!==prefix+"agent-activity")return;
    void (async()=>{
      try{
        assert.equal(r.status(),200);
        const v=await r.json();assert.equal(r.headers()["cache-control"],"no-store");
        assert.equal(await r.request().headerValue("x-expected-subject-id"),identity.id);
        assert.equal(await r.request().headerValue("x-expected-account-id"),identity.accountId);
        assert.equal(v.board_id,board);assert.ok(Number.isSafeInteger(v.seq));
        if(v.epoch===epoch)assert.ok(v.seq>seq);
        seq=v.seq;epoch=v.epoch;trace.push(v);
      }catch(e){errors.push(String(e))}
    })();
  };
  page.on("request",request);page.on("response",response);
  return {trace,requests,writes,errors,documents,presence,detach(){page.off("request",request);page.off("response",response)}};
}
async function setLocale(page,tag){
  const code=await page.evaluate(async tag=>{
    const path="/patchboard-private/api/account/preferences";
    const before=await fetch(path).then(r=>r.json());
    if(before.locale===tag)return 200;
    return (await fetch(path,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({locale:tag,expected_version:before.version,request_id:crypto.randomUUID()})})).status;
  },tag);assert.equal(code,200);
}
async function keyboardToggle(page,from,to){
  const b=toggle(page,from);await expect(b).toBeEnabled(opt);await b.focus();await b.press("Enter");
  await expect(toggle(page,to)).toBeFocused(opt);
}
export async function externalActivityProof({owner,editor,board,origin,api,authorize,connect,success,save,evidence,root}){
  const page=owner.page,controlBoard=await api(page,"boards",{title:"Wave94 observation control"});
  assert.equal(controlBoard.status,201);const other=controlBoard.body.board_id;
  assert.notEqual(other,board);
  const external=await externalActivityClient({owner,editor,board,api,authorize,connect,success,root});
  let control,mainTrace,controlTrace;
  try{
    await setLocale(page,"ru");
    await navigateStyled(page,origin+"/boards/"+board);await expect(page.locator("html")).toHaveAttribute("lang","ru",opt);
    await page.getByRole("button",{name:"Настройки модели",exact:true}).click();
    await page.getByLabel("Идентификатор модели",{exact:true}).fill("fixture-model");
    await page.getByLabel("API-ключ провайдера",{exact:true}).fill("synthetic-test-key");
    await page.getByRole("button",{name:"Готово",exact:true}).click();
    await expect(ask(page)).toBeEditable(opt);
    control=await page.context().newPage();
    await navigateStyled(control,origin+"/boards/"+other);await expect(control.locator("html")).toHaveAttribute("lang","ru",opt);
    mainTrace=watch(page,board,owner.identity,origin);controlTrace=watch(control,other,owner.identity,origin);
    await toggle(control,observe).click();await expect(status(control)).toHaveText(unknown,opt);
    await expect.poll(()=>controlTrace.trace.length,opt).toBeGreaterThan(0);
    await page.bringToFront();
    const draft="Wave94 сохранённый черновик";await ask(page).fill(draft);
    const results=[];
    const assertQuiet=async()=>{
      await expect(status(control)).toHaveText(unknown,opt);
      assert.ok(controlTrace.trace.length>0&&controlTrace.trace.every(v=>v.status==="unknown"&&v.active_count===0));
      assert.ok(controlTrace.requests.every(r=>r.method==="GET"&&r.board===other));
    };
    const read=async id=>{const r=await api(page,"canvas/entity?board_id="+board+"&entity_id="+id);assert.equal(r.status,200);return r.body};
    const latest=async (start,predicate)=>{
      await expect.poll(()=>mainTrace.trace.slice(start).findLast(predicate)??null,activeOpt).not.toBeNull();
      return mainTrace.trace.slice(start).findLast(predicate);
    };
    const assertDraft=async()=>{
      await expect(toggle(page,back)).toBeFocused(opt);await expect(ask(page)).toHaveValue(draft,opt);
      await expect(ask(page)).not.toBeEditable(opt);await expect(send(page)).toBeDisabled(opt);
    };
    for(const [width,height,version] of [[1440,900,1],[430,756,2]]){
      await page.setViewportSize({width,height});await keyboardToggle(page,observe,back);await assertDraft();
      const start=mainTrace.trace.length;
      await external.held({read,active:async tool=>{
        await expect(status(page)).toHaveText(activeText,activeOpt);
        const value=await latest(start,v=>v.status==="active"&&v.active_count===1);
        await assertDraft();await assertQuiet();return value;
      },recent:async tool=>{
        await expect(status(page)).toHaveText(recentText(tool),opt);
        const value=await latest(start,v=>v.status==="recent"&&v.active_count===0&&v.last_tool===tool&&v.last_result==="committed");
        await assertDraft();await assertQuiet();return value;
      }},version);
      const canonical=external.rows.at(-1).canonical;
      await expect(page.getByRole("button",{name:canonical.payload.label.markdown,exact:true})).toBeVisible(opt);
      await expect(page.locator(".ProseMirror").getByText(canonical.payload.content.markdown,{exact:true})).toBeVisible(opt);
      let rects=[];
      await expect.poll(async()=>{
        rects=await Promise.all([mode(page).boundingBox(),ask(page).boundingBox(),send(page).boundingBox(),toggle(page,back).boundingBox()]);
        return rects.every(r=>inside(r,width,height))&&!intersects(rects[0],rects[1])&&!intersects(rects[0],rects[2])&&!intersects(rects[1],rects[2]);
      },opt).toBe(true);
      await page.screenshot({path:join(evidence,"wave94-observe-ru-"+width+".png"),animations:"disabled"});
      await keyboardToggle(page,back,observe);await expect(ask(page)).toBeEditable(opt);await expect(ask(page)).toHaveValue(draft,opt);
      await expect(status(page)).toHaveCount(0,opt);
      const count=mainTrace.requests.length;await page.waitForTimeout(1700);assert.equal(mainTrace.requests.length,count);
      results.push({width,height,version,rects,focusPreserved:true,draftPreserved:true,pollAfterExit:0});
    }
    await assertQuiet();await toggle(control,back).click();
    assert.deepEqual(mainTrace.errors,[]);assert.deepEqual(controlTrace.errors,[]);
    assert.deepEqual(mainTrace.writes,[]);assert.deepEqual(controlTrace.writes,[]);
    assert.deepEqual(mainTrace.documents,[]);assert.deepEqual(controlTrace.documents,[]);
    assert.ok(mainTrace.requests.every(r=>r.method==="GET"&&r.board===board));
    assert.deepEqual(await read(external.id),await external.get());
    await save("wave94-external-activity-result",{boardId:board,controlBoardId:other,rows:external.rows,results,controlQuiet:true,nativeEntityAndAssistantWrites:0,independentOAuthEditor:true,actualStatus:true,controlPolls:controlTrace.trace.length,observerPolls:mainTrace.trace.length});
    console.log("WAVE94_EXTERNAL_ACTIVITY_PASS");
  }finally{
    mainTrace?.detach();controlTrace?.detach();if(control)await control.close().catch(()=>{});
    await external.close().catch(()=>{});await setLocale(page,"en").catch(()=>{});
  }
}
