/** UX acceptance for the native widgets; this does not exercise canvas layout. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
const load=key=>import(pathToFileURL(process.env[key]).href);
const {compileApplet}=await load('DIM0_APPLET_COMPILER');
const {evalExpr,runHandler,makeCtx}=await load('DIM0_APPLET_INTERPRETER');
const manifest=id=>JSON.parse(readFileSync(join(resolve(process.argv[2]||'.'),'vlad-native-'+id+'.json')));
const A='11111111-1111-4111-8111-111111111111', B='22222222-2222-4222-8222-222222222222';
const names=['impact.json','impact-report.html','impact-details.json','bsl-analysis.json','bsl-analysis.html'];
const receipt=(id,mode,files=names)=>({id,mode,verified:true,label:mode+' · '+id,artifacts:files.map(fileName=>({fileName,receiptId:id}))});
const feed=[receipt(A,'demo'),receipt(B,'prepared')];
function mount(id,saved={},receipts=feed){
 let source=manifest(id).nodes.find(n=>n.kind==='applet').source;
 source=source.replace(/(verifiedReceipts|receipts):\s*\[\]/,(_m,key)=>key+':'+JSON.stringify(receipts));
 const compiled=compileApplet(source);
 assert.ok(compiled.ok,JSON.stringify(compiled));
 const tree=compiled.tree;
 let state={...tree.scopes.state,...JSON.parse(JSON.stringify(saved))};
 function env(event){
  const e=new Map([...Object.entries(tree.scopes.data),...Object.entries(state),['$event',event]]);
  for(const [k,v] of Object.entries(tree.scopes.derived||{})) e.set(k,evalExpr(v,e,makeCtx()));
  return e;
 }
 const evaluate=(x,e)=>evalExpr(x,e,makeCtx());
 const children=n=>n.kids||n.children||[];
 function visit(n,e){
  if(!n)return [];
  if(n.k==='cond')return visit(evaluate(n.test,e)?n.then:n.else,e);
  if(n.k==='el')return [n,...children(n).flatMap(k=>visit(k,e))];
  return [];
 }
 const prop=(n,k,e)=>n.bind?.[k]?evaluate(n.bind[k],e):n.props?.[k];
 const text=(n,e)=>children(n).filter(c=>c.k==='txt').map(c=>c.v??evaluate(c.x,e)).join('').trim();
 const entries=()=>{const e=env();return visit(tree.root,e).map(n=>({n,label:text(n,e),get:k=>prop(n,k,e)}));};
 const byLabel=label=>entries().find(x=>['Button','button'].includes(x.n.tag)&&x.label===label);
 function fire(x,ev,event){
  assert.ok(x,'not found');assert.ok(!x.get('disabled'),'disabled: '+x.label);
  const action=x.n.on?.[ev];assert.ok(action,'no '+ev);
  state=runHandler(action,env(event),state,makeCtx()).state;
 }
 return {
  entries,
  state:()=>JSON.parse(JSON.stringify(state)),
  press:label=>byLabel(label)?.get('aria-pressed'),
  enabled:label=>!!byLabel(label)&&!byLabel(label).get('disabled'),
  click:label=>fire(byLabel(label),'click'),
  change:(tag,value)=>fire(entries().find(x=>x.n.tag===tag),'change',{value}),
  show:s=>entries().some(x=>x.label.includes(s)),
 };
}
test('01: one selected step, different wording for issue vs colleague handoff',()=>{
 const w=mount('01');
 w.click('Решение');
 assert.equal(w.press('Решение'),true);assert.equal(w.press('Запрос'),false);
 assert.ok(w.show('Передача кейса коллеге'));
 assert.equal(w.enabled('Тест и выдача · макет'),true);
 assert.equal(manifest('01').nodes.find(n=>n.key==='case-handoff').kind,'sheet');
});
test('02: explicit current tab; named receipt and three-row analyst Sheet route',()=>{
 const w=mount('02');w.click('Материалы');
 assert.equal(w.press('Материалы'),true);assert.ok(w.show('Заполнить лист аналитика'));
 assert.equal(mount('02',w.state()).press('Материалы'),true);
 assert.ok(manifest('02').nodes.find(n=>n.key==='notes').text.includes('Ручная проверка'));
});
test('03: refusal remains readable after moving away from declined card and reopening',()=>{
 const w=mount('03',{selected:3,step:3,rejected:true});
 assert.ok(w.show('Отклонено · выдача закрыта'));
 assert.ok(w.show('Здесь будут тестовые пакеты'));
 assert.equal(w.enabled('Выдать пакет · макет'),false);
});
test('04: named route diagram and named evidence destination without rebinding',()=>{
 const w=mount('04');assert.ok(w.entries().some(x=>x.get('role')==='img'&&x.get('aria-label')==='Карта 12 связей рабочего маршрута'));
 w.click('Только список');assert.ok(w.show('Подтверждённые прогоны · пять файлов'));
 assert.equal(w.press('Квитанция'),true);
});
test('05: stale binding never claims active linkage; print failure announced',()=>{
 const stale=mount('05',{candidate:A,attached:A,runStages:[{id:A,phase:6,decision:'approved',test:'passed'}]},[feed[1]]);
 assert.ok(stale.show('в архиве'));
 assert.equal(stale.show('Привязан:'),false);assert.equal(stale.show('Привязан'),false);
 const failed=mount('05',{candidate:A,attached:A,runStages:[{id:A,phase:4,decision:'approved',test:'failed'}]});
 assert.ok(failed.entries().some(x=>x.get('role')==='alert'&&x.label.includes('Передача запрещена')));
 assert.equal(failed.enabled('Смоделировать передачу'),false);
});
const progress={stage:'approval',requested:true,exported:true,attachedRun:A,typedRun:A,decision:'approved',reason:'',packaged:true,tested:true,delivered:true};
const attach='Указать привязанный прогон для макета', replace='Заменить прогон и начать заново', cancel='Продолжить с текущим прогоном';
test('06: typo, whitespace, preview, cancel and reload preserve approved A; explicit B starts fresh',()=>{
 const w=mount('06',progress);
 w.change('input',A+' ');assert.equal(w.state().delivered,true);
 w.change('input',A.slice(0,-1));assert.equal(w.state().attachedRun,A);
 assert.ok(w.show('Квитанция не найдена'));
 const reopened=mount('06',w.state());assert.equal(reopened.state().decision,'approved');
 assert.ok(reopened.show('Demo · '+A+' · 5/5 · Согласовано'));
 reopened.change('select',B);assert.equal(reopened.state().delivered,true);
 assert.ok(reopened.show('Для просмотра выбран Prepared · '+B));
 reopened.click(attach);assert.equal(reopened.state().attachedRun,A);
 const awaiting=mount('06',reopened.state());
 assert.equal(awaiting.state().attachedRun,A);assert.equal(awaiting.state().replaceRun,B);
 awaiting.click(cancel);assert.equal(awaiting.state().typedRun,A);assert.equal(awaiting.state().delivered,true);
 awaiting.change('select',B);awaiting.click(attach);awaiting.click(replace);
 assert.equal(awaiting.state().attachedRun,B);assert.equal(awaiting.state().decision,'pending');assert.equal(awaiting.state().delivered,false);
 const replaced=mount('06',awaiting.state());
 assert.equal(replaced.state().attachedRun,B);assert.ok(replaced.show('Prepared · '+B+' · 5/5 · Ожидает решения'));
 assert.equal(replaced.enabled('Согласовать в макете'),true);
});
test('06: preview mismatch blocks decision; persisted refusal, valid unique 5/5 only',()=>{
 const w=mount('06',{...progress,decision:'pending',packaged:false,tested:false,delivered:false});
 w.change('select',B);assert.equal(w.enabled('Согласовать в макете'),false);
 w.click(cancel);w.change('textarea','Неверный объект');w.click('Вернуть на доработку');
 const reopened=mount('06',w.state());assert.equal(reopened.state().decision,'rejected');
 reopened.change('input',A.slice(0,-1));reopened.change('input',A);
 assert.equal(reopened.enabled('Согласовать в макете'),false);assert.equal(reopened.enabled(attach),false);
 assert.equal(mount('06',{stage:'approval',exported:true,typedRun:B},[receipt(B,'prepared',names.slice(1))]).enabled(attach),false);
 assert.equal(mount('06',{stage:'approval',exported:true,typedRun:B},[feed[1],feed[1]]).enabled(attach),false);
});
