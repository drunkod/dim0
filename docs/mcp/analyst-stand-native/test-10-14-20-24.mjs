// Run with the DIM0 source TypeScript loader and DIM0_APPLET_SOURCE pointing to src/features/applet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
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
   on: x.on || {} }, ...ch.flatMap(k => nodes(k, e))];
 }
 const all = () => nodes(tree.root, env());
 const button = label => all().find(x => x.button && x.text === label);
 const event = (x, action, value, force = false) => {
  assert.ok(x && x.on[action], n + " missing visible handler for " + action + " " + value);
  if (!force) assert.ok(!x.disabled, n + " unexpectedly disabled " + (x.text || x.id));
  const e = env(); e.set("$event", { value });
  state = runHandler(x.on[action], e, state, makeCtx()).state;
 };
 return {
  click(label, force) { assert.ok(button(label), n + " missing button: " + label); event(button(label), "click", undefined, force); },
  change(id, value) { event(all().find(x => x.id === id), "change", value); },
  blocked(label) { assert.equal(button(label)?.disabled, true, "must be disabled: " + label); this.click(label, true); },
  absent: label => !button(label),
  text: () => all().map(x => x.text).join("\n"),
  snapshot: () => JSON.parse(JSON.stringify(state)),
 };
}
const A = "11111111-1111-4111-8111-111111111111";
const words = "Проверить роль на дату";
const changed = "Сначала проверить два назначения на разные даты";
const cause = "Нет доказательства назначения";
const receipt = {id:A, mode:"demo", verified:true, label:"Demo", artifacts:
 ["impact.json","impact-details.json","impact-report.html","bsl-analysis.json","bsl-analysis.html"].map(fileName=>({fileName,receiptId:A,sizeBytes:1}))};
const tests = {
 10() {
  let a = app(10, {}, { bound:A, boundMode:"demo", phase:"review", summary:words, reason:cause });
  a.click("Отклонить");
  a.click("Очистить локальный разбор и выбрать другой прогон");
  a = app(10, {}, a.snapshot());
  a.change("v10-receipt",A+" ");
  a.click("Я сверил квитанцию и 5 файлов в Sheet");
  a.click("Указать сверенную квитанцию в разборе");
  a.change("v10-summary", " Проверить   роль на дату  ");
  a.blocked("Отправить макет на согласование");
  assert.equal(a.snapshot().phase,"ready");
  assert.equal(a.snapshot().refusals[0].reason,cause);
  a.change("v10-summary",changed);
  a.click("Отправить макет на согласование");
  a.click("Согласовать макет");
  assert.ok(a.text().includes(changed),"approved conclusion must stay readable");
 },
 11() {
  let a = app(11,{}, {stage:3, receipt:A, five:true, summary:words, why:cause});
  a.click("Отклонить и заблокировать выпуск");
  a = app(11,{},a.snapshot());
  a.blocked("Запросить новое согласование");
  assert.equal(a.snapshot().why,cause);
  a.change("v11-summary",changed);
  a.click("Запросить новое согласование");
  assert.equal(a.snapshot().stage,3);
  assert.equal(a.snapshot().refusals[0].reason,cause);
  assert.ok(a.absent("Отметить макет пакета готовым"));
  a.click("Согласовать макет");
  assert.equal(a.snapshot().stage,4);
 },
 12() {
  let a = app(12,{}, {exported:true, receipt:A, boundMode:"demo", draftReceipt:A, seenAll:true, decision:"pending",finding:words,reason:cause});
  a.click("Вернуть на доработку");
  a = app(12,{},a.snapshot());
  a.change("n12-finding","  Проверить\n роль  на дату ");
  a.blocked("Передать доработанный вывод");
  a.blocked("Имитировать проверку печати");
  a.change("n12-finding",changed);
  a.click("Передать доработанный вывод");
  a.blocked("Собрать учебный пакет");
  a.click("Согласовать");
  a.blocked("Имитировать проверку печати");
  a.click("Собрать учебный пакет");
  a.click("Имитировать проверку печати");
  assert.equal(a.snapshot().refusals[0].reason,cause);
  a.change("n12-mode","prepared");
  assert.equal(a.snapshot().printed,true);
  assert.equal(a.snapshot().receipt,A);
  a.blocked("Подтвердить замену прогона");
 },
 13() {
  const a = app(13);
  a.click("Выбрать DT");
  a.click("Отметить источник · учебно");
  a.click("Остановить: изоляция не подтверждена");
  assert.ok(a.snapshot().rejected);
  assert.ok(a.absent("Отметить подготовку XML/BSL · учебно"));
  a.click("Новый учебный вход того же формата");
  assert.deepEqual([a.snapshot().packageMode,a.snapshot().entry,a.snapshot().stage,a.snapshot().rejected],["DT",2,0,false]);
  a.click("Отметить источник · учебно");
  a.click("Отметить изоляцию · макет");
  a.click("Отметить подготовку XML/BSL · учебно");
  assert.equal(a.snapshot().stage,3);
 },
 14() {
  const first = {target:"Роль",scope:"object",label:"Один объект",include:"XML",omit:"статистика"};
  const a = app(14,{}, {recorded:first,target:"Роль",include:"XML\n  BSL",omit:" bsl \r\nстатистика"});
  a.blocked("Зафиксировать охват");
  assert.deepEqual(a.snapshot().recorded,first);
  const fresh = app(14,{}, {...a.snapshot(),omit:"динамика"});
  fresh.click("Зафиксировать охват");
  assert.equal(fresh.snapshot().recorded.omit,"динамика");
 },
 20() {
  const a = app(20,{}, {draft:"not-verified"});
  a.blocked("Указать ID в макете");
  a.click("Я сверил пять файлов");
  a.click("Указать ID в макете");
  assert.match(a.text(), /ID со слов оператора/);
  a.click("Симулировать");
  a.change("v20-review",words);
  a.click("Отметить учебный допуск");
  for (const [label,code] of [["Вход не подходит","2"],["Результат неполный","3"]]) {
   a.click(label);
   a.click("Сменить сценарий без заметки");
   assert.equal(a.snapshot().approved,false);
   a.click("Повторить только симуляцию");
   a.change("v20-review",words);
   a.blocked("Отметить учебный допуск");
   assert.match(a.text(),new RegExp("exit "+code));
  }
 },
 21() {
  const mark = "совпало (макет)", mismatch = "расхождение (макет)";
  const a = app(21, {}, {stage:1, linked:"ручной-ID", checked:true, a:mark,b:mark,c:mismatch});
  a.blocked("Открыть макет согласования");
  a.change("v21-mismatch",cause);
  a.click("Зафиксировать возврат по расхождению");
  assert.deepEqual([a.snapshot().stage,a.snapshot().reason,a.snapshot().c],[4,cause,mismatch]);
  assert.match(a.text(), /ID квитанции со слов оператора/);
  assert.match(a.text(),/Факт в клиенте 1С:/);
  assert.ok(a.absent("Согласовать план · макет"));
  a.click("Повторить репетицию");
  assert.equal(a.snapshot().stage,1);
  assert.equal(a.snapshot().linked,"ручной-ID");
  a.blocked("Открыть макет согласования");
 },
 22() {
  for (const scenario of ["signed","missing"]) for (const signer of ["","demo-chief"]) {
   const a = app(22, {verifiedReceipts:[receipt]}, {receipt:A,draft:A,checked:true,scenario,signer});
   a.click("Печать · открыть макет");
   const hasSigner = signer !== "";
   const matches = (scenario === "signed") === hasSigner;
   assert.ok(a.text().includes("Фактическое поле макета: "+(hasSigner ? "руководитель учебного отдела" : "пустое")));
   assert.ok(a.text().includes("Сверка: "+(matches ? "совпало" : "расхождение")));
   assert.ok(a.text().includes("Общее решение не меняется."));
   if(matches) a.click("Принять учебный сценарий"); else a.blocked("Принять учебный сценарий");
   assert.equal(a.snapshot().decision,matches?"approved":"pending");
  }
 },
 23() {
  const a = app(23);
  a.click("Внешний отчёт");
  assert.match(a.text(),/Дата \/ Роль \/ Ожидаемый подписант/);
  assert.match(a.text(),/само по себе не доказывает отсутствие записи/);
  const pkg = m(23).nodes.find(n=>n.key==="package").text;
  assert.match(pkg,/\| Тип \| EPF.*таблица.*ERF/);
  assert.match(pkg,/\| Дата \| Роль \| Ожидаемый подписант \|/);
  a.click("Таблица данных");
  assert.match(a.text(),/не наследует общий допуск/);
  assert.equal(a.snapshot().choice,1);
 },
 24() {
  const a = app(24);
  for(const name of ["CLI","TestPilot","Vanessa","EPF / ERF"]) {
   a.click(name);
   assert.match(a.text(), /Sheet плана независимы от общего решения/);
  }
  assert.match(m(24).nodes.find(n=>n.key==="plan").text,/При смене метода описать новое наблюдение/);
  assert.match(m(24).nodes.find(n=>n.key==="delivery").text,/\]\(@console\)/);
 },
};
let failures=0;
for(const [id,test] of Object.entries(tests)) {
 try { test(); console.log("PASS",id); }
 catch(err) { failures++; console.error("FAIL",id,err.message); }
}
if(failures) process.exitCode=1;
