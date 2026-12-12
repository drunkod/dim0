/** Native model regressions. Use exact Applet source checkout via DIM0_APPLET_SOURCE. No service. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath,pathToFileURL } from "node:url";
const base = resolve(process.argv[2] || fileURLToPath(new URL(".", import.meta.url)));
const applet = resolve(process.env.DIM0_APPLET_SOURCE||'webui/src/features/applet');
registerHooks({
 resolve(specifier, context, next) {
  const local = specifier.startsWith("@/") ? resolve(applet,"../..",specifier.slice(2)) : specifier;
  try { return next(local,context); }
  catch(e) {
   if(e.code==="ERR_UNSUPPORTED_DIR_IMPORT") return next(local+"/index.ts",context);
   if(e.code==="ERR_MODULE_NOT_FOUND" && (local.startsWith(".") || local.startsWith("/"))) return next(local+".ts",context);
   throw e;
  }
 }
});
const {compileApplet} = await import(pathToFileURL(join(applet,"compile/index.ts")).href);
const {evalExpr,runHandler,makeCtx} = await import(pathToFileURL(join(applet,"interpreter/index.ts")).href);
const A="11111111-1111-4111-8111-111111111111", B="22222222-2222-4222-8222-222222222222";
const names=["impact.json","impact-report.html","impact-details.json","bsl-analysis.json","bsl-analysis.html"];
function row(id,mode){return {id,mode,verified:true,label:mode+" "+id,artifacts:names.map(fileName=>({fileName,receiptId:id}))};}
const rows=[row(A,"demo"),row(B,"prepared")];
function widget(id, state={}, feed=rows) {
 const manifest=JSON.parse(readFileSync(join(base,"vlad-native-"+id+".json"),"utf8"));
 const source=manifest.nodes.find(n=>n.kind==="applet").source;
 const output=compileApplet(source);
 assert.equal(output.ok,true,JSON.stringify(output));
 const tree=output.tree;
 let data={...tree.scopes.data, ...(id===15?{receipts:feed}:{verifiedReceipts:feed})};
 let active={...tree.scopes.state,...JSON.parse(JSON.stringify(state))};
 function env(event={}){
  const e=new Map([...Object.entries(active),...Object.entries(data),["$event",event]]);
  for(const [k,v] of Object.entries(tree.scopes.derived||{})) e.set(k,evalExpr(v,e,makeCtx()));
  return e;
 }
 function elements(node) {
  if(!node) return [];
  if(node.k==="cond")return elements(evalExpr(node.test,env(),makeCtx())?node.then:node.else);
  if(node.k==="list")return [];
  if(node.k==="txt")return [node];
  if(node.k!=="el")return [];
  return [node,...(node.children||node.kids||[]).flatMap(elements)];
 }
 function text(n){return n.v??(n.x?evalExpr(n.x,env(),makeCtx()):"");}
 function find(name){
  const node=elements(tree.root).find(n=>n.props?.id===name || (n.tag==="Button" && (n.children||n.kids||[]).filter(k=>k.k==="txt").map(text).join("").trim()===name));
  assert.ok(node,name+" not rendered");
  return node;
 }
 function disabled(n) {return Boolean(n.props?.disabled||(n.bind?.disabled&&evalExpr(n.bind.disabled,env(),makeCtx())));}
 function apply(name,type,event={},force=false){
  const n=find(name);
  if(!force)assert.equal(disabled(n),false,name+" disabled");
  active=runHandler(n.on[type],env(event),active,makeCtx()).state;
 }
 return {disabled:n=>disabled(find(n)), click:(name,force=false)=>apply(name,"click",{},force),
  change:(name,value,force=false)=>apply(name,"change",{value},force),
  check:(name,checked)=>apply(name,"change",{checked}),
  attr:(name,key)=>{const n=find(name);return n.bind?.[key]?evalExpr(n.bind[key],env(),makeCtx()):n.props?.[key];},
  text:()=>elements(tree.root).filter(n=>n.k==="txt").map(text).join(" "),
  snapshot:()=>structuredClone(active)};
}
const cases={
 "13 distinct stops after reload":()=>{
  const uncertain=widget(13);uncertain.click("Выбрать DT");uncertain.click("Источник не подтверждён");
  assert.match(widget(13,uncertain.snapshot()).text(),/Запросите подтверждение источника/);
  const a=widget(13);a.click("Выбрать DT");a.click("Отметить источник · учебно");a.click("Остановить: изоляция не подтверждена");
  const stopped=widget(13,a.snapshot());assert.match(stopped.text(),/Нет отдельной тестовой базы/);
  assert.doesNotMatch(stopped.text(),/Отметить подготовку/);
 },
 "14 named accessible conflict and no launch before commit":()=>{
  const stale={target:"Объект",scope:"object",label:"Один объект",include:"XML",omit:"данные"};
  const a=widget(14,{target:"Объект",include:"XML\nМодуль BSL",omit:" модуль bsl \nПечать",recorded:stale});
  assert.equal(a.disabled("Зафиксировать охват"),true);
  assert.equal(a.attr("v14-include","aria-invalid"),true);
  assert.match(a.text(),/Исправьте строки в обоих списках/);
  assert.doesNotMatch(a.text(),/Дальше: запусти/);
  assert.deepEqual(a.snapshot().recorded,stale);
  a.change("v14-omit","Печать");assert.doesNotMatch(a.text(),/Дальше: запусти/);
  a.click("Зафиксировать охват");assert.match(a.text(),/Дальше: запусти/);
 },
 "15 active decision labels A even while previewing B, then B starts pending":()=>{
  const a=widget(15,{attached:A,candidate:B,decisions:[{id:A,value:"approved"}]});
  a.click("Границы");
  assert.match(a.text(),new RegExp("Demo.*"+A+".*принят.*Prepared.*"+B+".*только выбран"));
  a.click("Доказательства");a.click("Привязать квитанцию");
  assert.match(a.text(),new RegExp("Prepared.*"+B+".*ожидает"));
  assert.equal(a.snapshot().decisions.length,1);
 },
 "16 spaces, typo, reload, cancel, isolated replacement":()=>{
  const initial={receipt:A,sourceRef:"Source 18",finding:"Fact",hypothesis:"Hypothesis",seenFiles:true,decision:"approved",sent:true};
  const a=widget(16,initial);a.change("v16-receipt",A+" ");
  assert.equal(a.snapshot().finding,"Fact");assert.equal(a.snapshot().sent,true);
  a.change("v16-receipt",A.slice(0,-1));const r=widget(16,a.snapshot());
  assert.equal(r.disabled("Отметить передачу в макете"),true);assert.match(r.text(),/прежнего прогона сохранены/);
  r.click("Вернуться к привязанному прогону");assert.equal(r.snapshot().finding,"Fact");assert.equal(r.snapshot().sent,true);
  r.change("v16-select",B);r.click("Заменить прогон и начать новую сверку");
  assert.equal(r.snapshot().receipt,B);assert.equal(r.snapshot().finding,"");assert.equal(r.snapshot().seenFiles,false);
 },
 "17 explain invalid ID and retain evidence while correcting the draft":()=>{
  const a=widget(17,{receiptDraft:"wrong",proofA:"A",proofB:"B",proofC:"C",anchor:"file"});
  assert.match(a.text(),/Квитанция не найдена/);
  a.change("v17-receipt",A);a.click("Привязать квитанцию");
  assert.equal(a.snapshot().proofC,"C");assert.equal(a.snapshot().anchor,"file");assert.equal(a.snapshot().checked,false);
 },
 "18 tabs, newlines and NBSP do not remediate rejected basis":()=>{
  const a=widget(18,{receipt:A,receiptInput:A,mode:"demo",boundMode:"demo",proofRevision:2,revision:2,
    objectName:"А Б",artifact:"impact.json:2",proof:"Ошибочный вывод",
    refusals:[{revision:1,receipt:A,mode:"demo",objectName:"А Б",artifact:"impact.json:2",proof:"Ошибочный вывод",reason:"Неверный объект"}]});
  for (const sep of ["\u00a0","\t","\n","\u2003"]) {
   a.change("v18-proof","Ошибочный"+sep+"вывод");
   assert.equal(a.disabled("Передать на учебную проверку"),true,JSON.stringify(sep));
   assert.match(a.text(),/Это основание уже отклонено/);
  }
  a.change("v18-proof","Уточнённая связь по строке 2");a.click("Передать на учебную проверку");
  assert.equal(a.snapshot().phase,"review");
 },
};
let failures=0;
for(const [name,fn] of Object.entries(cases)){
 try{fn();console.log("PASS",name);}
 catch(e){failures++;console.error("FAIL",name,e.message);}
}
process.exitCode=failures?1:0;
