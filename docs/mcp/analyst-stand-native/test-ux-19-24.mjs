// Run with the DIM0 source TypeScript loader and DIM0_APPLET_SOURCE pointing to src/features/applet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { hydrate } from "./projection-core.ts";
const root = resolve(process.argv[2] || ".");
const source = resolve(process.env.DIM0_APPLET_SOURCE || "webui/src/features/applet");
const { compileApplet, validateApplet } = await import(pathToFileURL(join(source, "compile/index.ts")).href);
const { evalExpr, makeCtx, runHandler } = await import(pathToFileURL(join(source, "interpreter/index.ts")).href);
const m = n => JSON.parse(readFileSync(join(root, "vlad-native-" + n + ".json"), "utf8"));
function app(n, data = {}, prior = {}) {
 const template = m(n).nodes.find(x => x.kind === "applet").source;
 assert.ok(validateApplet(template).ok, n + " template fails native validator");
 const { ok, tree } = compileApplet(template);
 assert.ok(ok && tree.persist);
 let state = { ...tree.scopes.state, ...prior };
 const env = () => {
  const values = new Map(Object.entries({ ...tree.scopes.data, ...data, ...state }));
  for (const [k,v] of Object.entries(tree.scopes.derived || {})) values.set(k, evalExpr(v, values, makeCtx()));
  return values;
 };
 const ex = (x, e) => evalExpr(x, e, makeCtx());
 function nodes(x, e) {
  if (!x || x.k === "list") return [];
  if (x.k === "cond") return nodes(ex(x.test, e) ? x.then : x.else, e);
  if (x.k === "txt") return [];
  const ch = x.children || [];
  return [{ id: x.props?.id, disabled: x.bind?.disabled ? !!ex(x.bind.disabled, e) : !!x.props?.disabled,
   button: x.tag === "Button" || x.tag === "button",
   text: ch.filter(k => k.k === "txt").map(k => k.v ?? ex(k.x, e)).join("").trim(),
   pressed:x.bind?.["aria-pressed"] ? !!ex(x.bind["aria-pressed"], e) : x.props?.["aria-pressed"],
   on: x.on || {} }, ...ch.flatMap(k => nodes(k, e))];
 }
 const all = () => nodes(tree.root, env());
 const button = label => all().find(x => x.button && x.text === label);
 const event = (x, action, value, force = false) => {
  assert.ok(x && x.on[action], n + " missing visible handler for " + action + " " + value);
  if (!force) assert.ok(!x.disabled, n + " unexpectedly disabled " + (x.text || x.id));
  const e = env(); e.set("$event", { value, checked: value });
  state = runHandler(x.on[action], e, state, makeCtx()).state;
 };
 return {
  click(label, force) { assert.ok(button(label), n + " missing button: " + label); event(button(label), "click", undefined, force); },
  change(id, value) { event(all().find(x => x.id === id), "change", value); },
  blocked(label) { assert.equal(button(label)?.disabled, true, "must be disabled: " + label); this.click(label, true); },
  active(label) { return button(label)?.pressed; },
  absent: label => !button(label),
  text: () => all().map(x => x.text).join("\n"),
  snapshot: () => JSON.parse(JSON.stringify(state)),
 };
}
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const reports = ["impact.json","impact-details.json","impact-report.html","bsl-analysis.json","bsl-analysis.html"];
function row(id,mode) {
 return {id,mode,verified:true,generation:mode==="demo"?Number.MAX_SAFE_INTEGER-1:Number.MAX_SAFE_INTEGER,label:(mode==="demo"?"Demo":"Prepared")+" · "+id,artifacts:reports.map(fileName=>({fileName,receiptId:id,bytes:Number.MAX_SAFE_INTEGER,producer:fileName.startsWith("bsl")?"Лексический разбор BSL":"Статический анализ XML/BSL"}))};
}
const data={verifiedReceipts:[row(A,"demo"),row(B,"prepared")]};
for(const i of [19,22]) {
 const template=m(i).nodes.find(n=>n.kind==="applet").source;
 const hydrated=hydrate(template,template,data.verifiedReceipts);
 assert.equal(validateApplet(hydrated).ok,true,"hydrated Applet "+i);
 console.log("HYDRATED",i,hydrated.length);
}
const rationale="Не совпадает с заявкой";
const tests={
 19() {
  let a=app(19,data);
  a.change("v19-receipt",B);a.blocked("Сверить ID для упражнения 19");assert.match(a.text(),/относится к другому режиму/);
  a.change("v19-receipt",A);a.click("Сверить ID для упражнения 19");
  a.change("v19-origin-file","impact.json");a.change("v19-origin","Модуль · строка 1");
  a.click("Выбрать другой прогон");
  a.change("v19-pick",B);
  a.click("Отменить замену");
  assert.equal(a.snapshot().origin,"Модуль · строка 1");
  a.click("Выбрать другой прогон");
  a.change("v19-mode","prepared");
  a.change("v19-pick",B);
  a.click("Заменить прогон и начать заново");
  assert.equal(a.snapshot().receipt,B);
  assert.equal(a.snapshot().origin,"");
  a=app(19,data,a.snapshot());
  a.click("Выбрать другой прогон");a.change("v19-mode","demo");a.change("v19-pick",A);
  a.click("Заменить прогон и начать заново");
  assert.equal(a.snapshot().receipt,A);
  a.change("v19-decision","rejected");a.change("v19-rationale",rationale);a.click("Зафиксировать учебное решение");
  a=app(19,data,a.snapshot());
  a.blocked("Собрать макет пакета");
  a.click("Выбрать другой прогон");a.change("v19-mode","prepared");a.change("v19-pick",B);a.click("Заменить прогон и начать заново");
  a.click("Выбрать другой прогон");a.change("v19-mode","demo");a.change("v19-pick",A);
  a.blocked("Заменить прогон и начать заново");
  assert.equal(a.snapshot().receipt,B);
  assert.match(a.text(),/отказ/i);assert.ok(a.text().includes(rationale));
 },
 20() {
  let a=app(20,{}, {receipt:A,draft:A,pick:1,run:"input",attempts:1,review:rationale});
  a.click("Повторить только симуляцию");
  assert.equal(a.snapshot().attempts,1);
  a=app(20,{},a.snapshot());
  a.click("Отмена");
  assert.equal(a.snapshot().review,rationale);assert.equal(a.snapshot().attempts,1);
  a.click("Повторить только симуляцию");a.click("Повторить без заметки");
  assert.equal(a.snapshot().review,"");assert.equal(a.snapshot().attempts,2);
  a.blocked("Отметить учебный допуск");
 },
 21() {
  let a=app(21,{}, {stage:1,linked:A});
  a.click("Имитировать расхождение");a.change("v21-mismatch","Шаг 1: не тот документ");
  a.click("2. Заполнить подписанта");a.click("1. Открыть документ");
  assert.equal(a.snapshot().reason,"Шаг 1: не тот документ");
  a.click("Имитировать совпадение");a.click("3. Сверить печатную форму");
  a.click("Имитировать расхождение");
  a=app(21,{},a.snapshot());
  a.blocked("Зафиксировать возврат по расхождению");
  a.change("v21-mismatch","Шаг 3: не та подпись");a.click("Зафиксировать возврат по расхождению");
  assert.equal(a.snapshot().stage,4);
  assert.match(a.text(),/Шаг 3: не та подпись/);
  assert.match(a.text(),/Шаги с расхождением: 3/);
 },
 22() {
  let a=app(22,data,{receipt:A,draft:A,checked:true,scenario:"signed",signer:"demo-chief"});
  a.click("Печать · открыть макет");a.click("Принять учебный сценарий");a.click("Отметить учебную передачу");
  a.change("va22-receipt",A+" ");
  assert.equal(a.snapshot().delivered,true);
  a.change("va22-receipt","опечатка");a.blocked("Заменить квитанцию и начать заново");a=app(22,data,a.snapshot());
  assert.equal(a.snapshot().decision,"approved");
  assert.match(a.text(),/Квитанция не найдена/);
  a.click("Продолжить с текущей квитанцией");
  assert.equal(a.snapshot().delivered,true);
  a.change("va22-source","prepared");a.change("va22-pick",B);a.change("va22-files",true);
  a.click("Заменить квитанцию и начать заново");
  assert.equal(a.snapshot().receipt,B);assert.equal(a.snapshot().decision,"pending");assert.equal(a.snapshot().delivered,false);
  a=app(22,data,a.snapshot());
  a.change("va22-case","missing");a.click("Печать · открыть макет");a.click("Вернуть на доработку");
  a.change("va22-receipt",B+" ");
  assert.equal(a.snapshot().decision,"rejected");
  a.blocked("Отметить учебную передачу");
  a.click("Печать · открыть макет");a.blocked("Принять учебный сценарий");
 },
 23() {
  let a=app(23);
  a.click("Внешний отчёт");a=app(23,{},a.snapshot());
  assert.equal(a.active("Внешний отчёт"),true);
  assert.equal(a.active("Логика обработки"),false);
  assert.equal(a.active("Таблица данных"),false);
  assert.match(m(23).nodes.find(n=>n.key==="selector").source,/auto-fit/);
 },
 24() {
  let a=app(24);
  for(const name of ["CLI","TestPilot","Vanessa","EPF / ERF"]) {
   a.click(name);a=app(24,{},a.snapshot());
   assert.equal(a.active(name),true);
   assert.ok(a.text().includes("Выбран метод: "+name));
  }
 }
};
let failures=0;
for(const [id,test] of Object.entries(tests)) {
 try { test(); console.log("UX_PASS",id); }
 catch(err) { failures++; console.error("UX_FAIL",id,err.message); }
}
if(failures) process.exitCode=1;
