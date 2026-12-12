/** Synthetic contract tests of buttons and state via DIM0's real compiler/interpreter. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';

const base=resolve(process.argv[2]||fileURLToPath(new URL('.',import.meta.url)));
assert.ok(process.env.DIM0_APPLET_SOURCE,'Set DIM0_APPLET_SOURCE to the webui applet source directory.');
const root=resolve(process.env.DIM0_APPLET_SOURCE);
const {compileApplet,validateApplet}=await import(pathToFileURL(join(root,'compile/index.ts')).href);
const {evalExpr,runHandler,makeCtx}=await import(pathToFileURL(join(root,'interpreter/index.ts')).href);

const A='11111111-1111-4111-8111-111111111111';
const B='22222222-2222-4222-8222-222222222222';
const reports=['impact.json','impact-report.html','impact-details.json','bsl-analysis.json','bsl-analysis.html'];
function receipt(id,mode){return {id,mode,verified:true,artifacts:reports.map(fileName=>({fileName,receiptId:id}))};}
const both=[receipt(A,'demo'),receipt(B,'demo')];

export function setup(which,state={},feed=both){
 const manifest=JSON.parse(readFileSync(join(base,'vlad-native-'+String(which).padStart(2,'0')+'.json'),'utf8'));
 for(const n of manifest.nodes.filter(n=>n.kind==='applet'))assert.ok(validateApplet(n.source).ok,which+' '+n.key);
 const widget=manifest.nodes.find(n=>n.kind==='applet');
 const result=compileApplet(widget.source.replace(/("verifiedReceipts"|verifiedReceipts):\s*\[\]/,(_m,key)=>key+':'+JSON.stringify(feed)));
 assert.ok(result.ok,JSON.stringify(result));
 const tree=result.tree;
 let active={...tree.scopes.state,...JSON.parse(JSON.stringify(state))};
 function env(event){
  const e=new Map([...Object.entries(tree.scopes.data||{}),...Object.entries(active),['$event',event]]);
  for(const [k,v] of Object.entries(tree.scopes.derived||{}))e.set(k,evalExpr(v,e,makeCtx()));
  return e;
 }
 function nodes(n,e){
  if(!n)return [];
  if(n.k==='txt')return [];
  if(n.k==='cond')return nodes(evalExpr(n.test,e,makeCtx())?n.then:n.else,e);
  if(n.k!=='el')return [];
  return [n,...(n.children||n.kids||[]).flatMap(k=>nodes(k,e))];
 }
 function renderText(n,e){
  if(!n)return '';
  if(n.k==='txt')return String(n.v??evalExpr(n.x,e,makeCtx())??'');
  if(n.k==='cond')return renderText(evalExpr(n.test,e,makeCtx())?n.then:n.else,e);
  return (n.children||n.kids||[]).map(k=>renderText(k,e)).join(' ');
 }
 function select(selector){return nodes(tree.root,env()).filter(selector);}
 function unique(found){assert.equal(found.length,1,JSON.stringify(found));return found[0];}
 function buttons(label){
  const e=env();
  return select(n=>['button','Button'].includes(n.tag)&&(n.children||n.kids||[]).map(k=>k.k==='txt'?(k.v??evalExpr(k.x,e,makeCtx())):'').join('').trim()===label);
 }
 function disabled(n){return !!(n.props?.disabled||(n.bind?.disabled&&evalExpr(n.bind.disabled,env(),makeCtx())));}
 function fire(n,name,event){
  assert.ok(!disabled(n),'disabled: '+name);
  assert.ok(n.on?.[name],JSON.stringify(n));
  active=runHandler(n.on[name],env(event),active,makeCtx()).state;
 }
 return {
  text(){return renderText(tree.root,env()).replace(/ +/g,' ');},
  attr(label,name){const n=unique(buttons(label));return n.bind?.[name]?evalExpr(n.bind[name],env(),makeCtx()):n.props?.[name];},
  click(label){fire(unique(buttons(label)),'click');},
  disabled(label){return disabled(unique(buttons(label)));},
  has(label){return buttons(label).length>0;},
  change(which,value){fire(unique(select(n=>n.tag===which || n.props?.id===which)),'change',{value});},
  state:()=>JSON.parse(JSON.stringify(active)),
 };
}
const cases={
 6(){
  const init=setup(6);
  init.click('Зафиксировать запрос');
  init.click('Подготовить макет выгрузки');
  init.change('input',A);
  init.click('Указать привязанный прогон для макета');
  init.change('textarea','Неверное основание');
  init.click('Вернуть на доработку');
  const v=setup(6,init.state());
  v.change('input',A+' ');
  assert.equal(v.state().decision,'rejected','adding whitespace must preserve the refusal');
  assert.equal(v.state().reason,'Неверное основание');
  assert.equal(v.disabled('Указать привязанный прогон для макета'),true);
  v.change('input','');
  v.change('input',A);
  assert.equal(v.disabled('Указать привязанный прогон для макета'),true,'retyping A must not remove refusal');
  v.change('input',B);
  v.click('Указать привязанный прогон для макета');
  v.click('Заменить прогон и начать заново');
  assert.equal(v.state().decision,'pending','B needs its own approval');
  v.change('input',A);
  assert.equal(v.disabled('Указать привязанный прогон для макета'),true,'B does not erase A refusal');
  assert.deepEqual(v.state().refusals,[{id:A,reason:'Неверное основание'}]);
  v.change('input',B);
  for(const button of ['Согласовать в макете','Собрать пакет в макете','Проверить печать в макете','Передать результат в макете'])v.click(button);
  assert.equal(v.state().delivered,true);
 },
 7(){
  const v=setup(7,{stage:1,view:1});
  v.change('v07-receipt',A);
  v.click('Указать квитанцию и перейти к отчётам');
  v.change('v07-summary','Первый вывод');
  v.click('Отправить макет на согласование');
  v.change('v07-rejection','Проверен не тот объект');
  v.click('Отклонить и вернуть на доработку');
  assert.equal(v.disabled('Отправить макет на согласование'),true,'unchanged rejected finding blocked');
  v.change('v07-summary','Первый вывод ');
  assert.equal(v.disabled('Отправить макет на согласование'),true);
  v.change('v07-summary','Проверен правильный объект');
  v.click('Отправить макет на согласование');
  assert.equal(v.state().refusals[0].reason,'Проверен не тот объект');
  v.click('Предыдущий шаг');
  assert.equal(v.disabled('Отправить макет на согласование'),true);
  assert.equal(v.has('Отменить незавершённый проход и сменить квитанцию'),false);
  assert.equal(v.has('Новый проход с другой квитанцией'),false);
  v.click('К текущему шагу');
  assert.equal(v.has('Отменить незавершённый проход и сменить квитанцию'),true);
  for(const button of ['Согласовать макет','Собрать макет пакета','Имитировать проверку печати','Зафиксировать учебную передачу'])v.click(button);
  assert.equal(v.state().delivered,true);
 },
 8(){
  const v=setup(8);
  v.change('v08-receipt',A);
  v.click('Привязать квитанцию к проверке');
  v.click('Подготовить макет выгрузки');
  v.change('v08-report','BSL · 1');
  v.change('v08-finding','Первый вывод');
  v.change('v08-criterion','Сверка на дату');
  v.click('Отправить макет заявки');
  v.change('v08-reason','Не тот отчёт');
  v.click('Вернуть на доработку');
  v.change('v08-receipt',A+' ');
  assert.equal(v.state().decision,'rejected','whitespace-only comparison must keep active identity');
  assert.equal(v.state().reason,'Не тот отчёт');
  assert.equal(v.state().criterion,'Сверка на дату');
  assert.equal(v.state().finding,'Первый вывод');
  assert.equal(v.disabled('Отправить макет заявки'),true);
  v.change('v08-report','BSL · 2');
  v.click('Отправить макет заявки');
  assert.equal(v.state().refusals[0].reason,'Не тот отчёт');
  v.click('Согласовать');
  v.change('v08-receipt',B);
  assert.equal(v.state().decision,'approved','editing a candidate cannot clear admission');
  assert.equal(v.disabled('Собрать макет пакета'),true,'no action for mismatched ID');
  v.click('Заменить прогон и начать с нового вывода');
  assert.equal(v.state().decision,'pending','explicit replacement requires a fresh decision');
  assert.equal(v.state().stage,0);
 },
 9(){
  const v=setup(9);
  v.change('v09-receipt',A);
  v.click('Зафиксировать сверенный ID');
  v.change('v09-note','Диагноз A');
  v.click('Подтвердить сверку пяти отчётов');
  v.change('v09-reason','Нет основания');
  v.click('Отклонить');
  assert.equal(v.disabled('Собрать макет пакета'),true);
  const stale=setup(9,v.state(),[both[1]]);
  stale.click('Начать с актуальной квитанции');
  const restored=setup(9,stale.state());
  assert.deepEqual(restored.state().history,[{id:A,mode:'demo',verdict:'rejected',reason:'Нет основания',note:'Диагноз A',lastStep:'решение'}],'stale reset archives the refusal and the accepted finding');
  restored.change('v09-receipt',A);
  assert.equal(restored.disabled('Зафиксировать сверенный ID'),true);
  restored.change('v09-receipt',B);
  restored.click('Зафиксировать сверенный ID');
  restored.click('Отменить незавершённую привязку');
  assert.equal(restored.state().history.at(-1).verdict,'pending','cancel does not fabricate a decision');
  restored.change('v09-receipt',B);
  restored.click('Зафиксировать сверенный ID');
  restored.change('v09-note','Диагноз B');
  for(const button of ['Подтвердить сверку пяти отчётов','Согласовать макет','Собрать макет пакета','Зафиксировать макет проверки','Завершить учебную передачу','Новый прогон без переноса решения'])restored.click(button);
  assert.equal(restored.state().history.at(-1).note,'Диагноз B');
 },
};
if (resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
const which=process.argv[3]?[Number(process.argv[3])]:[6,7,8,9];
for(const n of which){cases[n]();console.log('NATIVE_0'+n+'_REGRESSION_PASS');}
}
