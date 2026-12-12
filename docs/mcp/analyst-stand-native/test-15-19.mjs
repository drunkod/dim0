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
  text:()=>elements(tree.root).filter(n=>n.k==="txt").map(text).join(" "),
  snapshot:()=>structuredClone(active)};
}
const cases={
 "15 stale":()=>{
  const w=widget(15,{attached:A,candidate:A,decisions:[{id:A,value:"approved"}]},[rows[1]]);
  assert.doesNotMatch(w.text(),/Учебная проверка принята/);
  assert.match(w.text(),/архивное/);
 },
 "16 invalid refusal and stale":()=>{
  const w=widget(16,{mode:"prepared",receipt:A,reason:"Неверный режим"});
  w.click("Вернуть на доработку");
  assert.equal(w.snapshot().decision,"rejected");
  assert.equal(w.disabled("Отметить передачу в макете"),true);
  const old=widget(16,{receipt:A,decision:"approved",sent:true},[rows[1]]);
  assert.match(old.text(),/архивные/);
 },
 "17 stale":()=>{
  const w=widget(17,{receipt:A,outcome:"approved",anchor:"lines",proofA:"A",proofB:"B",proofC:"edge",checked:true},[rows[1]]);
  assert.doesNotMatch(w.text(),/Макет согласован/);
  assert.match(w.text(),/архивная/);
  assert.equal(w.disabled("Отметить учебную выдачу"),true);
 },
 "18 revision scope":()=>{
  const w=widget(18);
  w.change("v18-receipt",A);w.click("Привязать квитанцию");
  w.change("v18-object","Приказ");w.change("v18-artifact","impact.json:2");w.change("v18-proof","Ошибочный вывод");
  w.click("Передать на учебную проверку");w.change("v18-reason","Неверный объект");w.click("Вернуть на доработку");w.click("Открыть следующую ревизию");
  assert.equal(w.disabled("Передать на учебную проверку"),true,"Rejected unchanged proof immediately enabled submission");
  const next=widget(18,w.snapshot());
  next.click("Привязать квитанцию");
  next.change("v18-object"," Приказ ");next.change("v18-artifact","impact.json:2");next.change("v18-proof","Ошибочный вывод ");
  assert.equal(next.disabled("Передать на учебную проверку"),true);
  next.change("v18-proof","ОШИБОЧНЫЙ   вывод");assert.equal(next.disabled("Передать на учебную проверку"),true);
  next.click("Передать на учебную проверку",true);assert.equal(next.snapshot().phase,"draft");
  assert.equal(next.snapshot().refusals[0].reason,"Неверный объект");
  next.change("v18-proof","Уточнённая связь по строке 2");next.click("Передать на учебную проверку");next.click("Согласовать");next.click("Зафиксировать учебный пакет");
  assert.equal(next.snapshot().packageId,"PKG-Z-018-R2-"+A);
 },
 "18 foreign draft":()=>{
  const w=widget(18);
  w.change("v18-receipt",A);w.click("Привязать квитанцию");
  w.change("v18-object","Объект A");w.change("v18-artifact","impact.json:2");w.change("v18-proof","Факт A");
  w.change("v18-receipt",B);w.change("v18-mode","prepared");
  assert.equal(w.disabled("v18-proof"),true);
  w.change("v18-object","Объект B",true);w.change("v18-proof","Факт B",true);
  assert.equal(w.disabled("Передать на учебную проверку"),true);
  w.change("v18-receipt",A);w.change("v18-mode","demo");
  assert.equal(w.snapshot().proof,"Факт A");assert.equal(w.snapshot().objectName,"Объект A");
  assert.equal(w.disabled("Передать на учебную проверку"),false);
 },
 "19 known source and role":()=>{
  const payload={receipt:A,receiptInput:A,origin:"нет ссылки",candidate:"не установлен",sampleRole:"lead",comparison:"match",layout:true,draft:"approved",rationale:"Учебная проверка на две даты"};
  const bad=widget(19,payload);
  assert.equal(bad.disabled("Зафиксировать учебное решение"),true);
  bad.click("Зафиксировать учебное решение",true);assert.equal(bad.snapshot().verdict,"pending");
  const known={...payload,origin:"Report, section 1",candidate:"lead",reportFile:"impact.json",sourceChecked:true};
  const noFile=widget(19,{...known,reportFile:""});assert.equal(noFile.disabled("Зафиксировать учебное решение"),true);
  const unchecked=widget(19,{...known,sourceChecked:false});assert.equal(unchecked.disabled("Зафиксировать учебное решение"),true);
  const mismatch=widget(19,{...known,sampleRole:"delegate"});assert.equal(mismatch.disabled("Зафиксировать учебное решение"),true);
  const wrongOwner=widget(19,known,[{...rows[0],artifacts:rows[0].artifacts.map(f=>({...f,receiptId:B}))}]);assert.match(wrongOwner.text(),/Квитанция устарела/);assert.doesNotMatch(wrongOwner.text(),/Зафиксировать учебное решение/);
  const reset=widget(19,known);reset.change("v19-candidate","delegate");
  assert.equal(reset.snapshot().layout,false);assert.equal(reset.snapshot().sourceChecked,false);assert.equal(reset.snapshot().comparison,"");
  const good=widget(19);
  good.change("v19-receipt",A);good.click("Сверить ID для упражнения 19");
  good.change("v19-origin-file","impact.json");good.change("v19-origin","Report, section 1");
  good.change("v19-candidate","lead");good.check("v19-source-checked",true);
  good.click("Сверила поле и место подписи");good.change("v19-compare","match");
  good.change("v19-decision","approved");good.change("v19-rationale",payload.rationale);
  good.click("Зафиксировать учебное решение");good.click("Собрать макет пакета");good.click("Отметить учебный тест");good.click("Отметить учебную передачу");
  assert.equal(good.snapshot().delivered,true);
 }
};
let failures=0;
for(const [name,fn] of Object.entries(cases)){
 try{fn();console.log("PASS",name);}
 catch(e){failures++;console.error("FAIL",name,e.message);}
}
process.exitCode=failures?1:0;
