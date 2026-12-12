/** Deterministic DIM0 model regression, without any board connection.
 * DIM0_APPLET_COMPILER and DIM0_APPLET_INTERPRETER point at the native ESM
 * entries (or bundles of compile/index.ts and interpreter/index.ts respectively).
 * Optional argv[2] selects the baseline or candidate manifest directory.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {test} from 'node:test';
const dir=resolve(process.argv[2]||dirname(fileURLToPath(import.meta.url)));
const open=id=>JSON.parse(readFileSync(join(dir,'vlad-native-'+id+'.json'),'utf8'));
const get=async name=>import(pathToFileURL(resolve(process.env[name])).href);
const {compileApplet,validateApplet}=await get('DIM0_APPLET_COMPILER');
const {evalExpr,runHandler,makeCtx}=await get('DIM0_APPLET_INTERPRETER');
function widget(id, override={}, receipts){
 let source=open(id).nodes.find(n=>n.kind==='applet').source;
 if(receipts)source=source.replace(/receipts:\s*\[\]/,'receipts:'+JSON.stringify(receipts));
 assert.deepEqual(validateApplet(source),{ok:true});
 const tree=compileApplet(source).tree;
 let state={...tree.scopes.state,...JSON.parse(JSON.stringify(override))};
 const read=()=>{const e=new Map([...Object.entries(state),...Object.entries(tree.scopes.data)]);
   for(const [k,v] of Object.entries(tree.scopes.derived||{}))e.set(k,evalExpr(v,e,makeCtx()));
   return e;
 };
 function visit(n,env){
   if(!n)return [];
   if(n.k==='cond')return visit(evalExpr(n.test,env,makeCtx())?n.then:n.else,env);
   if(n.k!=='el')return [];
   return [n,...(n.children||n.kids||[]).flatMap(x=>visit(x,env))];
 }
 function field(n,key,env){return n.bind?.[key] ? evalExpr(n.bind[key],env,makeCtx()) : n.props?.[key];}
 function label(n,env){return (n.children||n.kids||[]).filter(x=>x.k==='txt').map(x=>x.v??evalExpr(x.x,env,makeCtx())).join('').trim();}
 const nodes=(tag)=>visit(tree.root,read()).filter(n=>n.tag===tag);
 const find=text=>nodes('Button').find(n=>label(n,read())===text);
 return {read,show:text=>visit(tree.root,read()).some(n=>label(n,read()).includes(text)),
   click(text){const e=read(), n=find(text); assert.ok(n,text+' not found'); assert.ok(!field(n,'disabled',e),text+' disabled'); state=runHandler(n.on.click,e,state,makeCtx()).state;},
   pressStatus(text){const n=find(text);assert.ok(n);return field(n,'aria-pressed',read());},
   enabled(text){const n=find(text);return !!n && !field(n,'disabled',read());},
   state:()=>state};
}
test('01: open route, choose analysis without run side effects; handoff is a separate native sheet',()=>{
 const w=widget('01');
 w.click('Анализ'); assert.deepEqual(w.state(),{item:2});
 const sheet=open('01').nodes.find(n=>n.key==='case-handoff');
 assert.equal(sheet?.kind,'sheet');
 for(const token of ['ID прогона','Доказательство','Следующий вопрос','](@receipt)','](@console)'])assert.ok(sheet.text.includes(token),token);
 assert.ok(open('01').links.some(l=>l.from==='route'&&l.to==='case-handoff'));
});
test('02: notes provide separate fields for fact, hypothesis and manual check',()=>{
 const w=widget('02');w.click('Материалы');assert.deepEqual(w.state(),{item:1});w.click('Доработка');assert.deepEqual(w.state(),{item:2});
 const sheet=open('02').nodes.find(n=>n.key==='notes');
 assert.match(sheet.text,/\| Категория \| Что зафиксировать \| Запись аналитика \|/);
 for(const label of ['Факт','Гипотеза','Ручная проверка'])assert.match(sheet.text,new RegExp('\\| '+label+' \\|'));
});
test('03: rejected training state prevents issue, next review is required; register links directly to the real receipts',()=>{
 const blocked=widget('03',{selected:2,step:3});
 blocked.click('Отклонить');
 for(const label of ['Согласовать · макет','Проверить и собрать пакет · макет','Выдать пакет · макет'])assert.equal(blocked.enabled(label),false);
 const restored=widget('03',blocked.state());restored.click('Исправить и вернуться к изменению');
 assert.equal(restored.state().step,2);restored.click('Отдать на согласование · макет');
 assert.equal(restored.enabled('Согласовать · макет'),true);
 const sheet=open('03').nodes.find(n=>n.key==='register');
 assert.ok(sheet.text.includes('локальная репетиция')&&sheet.text.includes('](@receipt)')&&sheet.text.includes('](@console)'));
});
test('04: keyboard-focusable button selection updates painted fill and text marker, persists map/list and keeps 12 route edges',()=>{
 const model=widget('04');
 model.click('Только список');model.click('Prepared'); assert.deepEqual(model.state(),{selected:'prepared',graph:false});
 assert.equal(model.pressStatus('Prepared'),true);
 const reopened=widget('04',model.state());assert.equal(reopened.pressStatus('Prepared'),true);reopened.click('Карта');
 const nodes=reopened.read().get('marks');
 assert.equal(nodes.find(n=>n.id==='prepared').color,'#B7CCFF');
 assert.equal(nodes.find(n=>n.id==='prepared').sublabel,'Выбрано');
 assert.equal(nodes.filter(n=>n.sublabel==='Выбрано').length,1);
 assert.equal(reopened.read().get('strokes').length,12);
 const sheet=open('04').nodes.find(n=>n.key==='receipt');
 assert.ok(sheet.text.includes('](@receipt)')&&sheet.text.includes('](@console)'));
});
const A='11111111-1111-4111-8111-111111111111', B='22222222-2222-4222-8222-222222222222';
const names=['impact.json','impact-report.html','impact-details.json','bsl-analysis.json','bsl-analysis.html'];
function receipt(id, mode='demo', files=names){return {id,mode,verified:true,label:(mode==='demo'?'Demo':'Prepared')+' · '+id,artifacts:files.map(fileName=>({fileName,receiptId:id}))};}
test('05: stale prior completion is archived with no active stages or transfer; explicit new binding starts from 0',()=>{
 const state={candidate:A,attached:A,runStages:[{id:A,phase:6,decision:'approved',test:'passed'}]};
 const stale=widget('05',state,[receipt(B,'prepared')]);
 assert.equal(stale.read().get('linked'),false);
 assert.equal(stale.read().get('phase'),0);
 assert.equal(stale.read().get('complete'),false);
 assert.ok(stale.show('Архив локальной репетиции'));
 assert.equal(stale.enabled('Смоделировать передачу'),false);
 const newLink=widget('05',{...state,candidate:B},[receipt(B,'prepared')]);newLink.click('Привязать');
 assert.equal(newLink.state().attached,B);assert.equal(newLink.read().get('phase'),0);
});
test('05: exactly 3+2 expected names per receipt, no wrong owner/mode, unchecked, missing or duplicate files; order independent',()=>{
 const full=receipt(A);
 const bad=[
  [],[receipt(B)],[receipt(A,'unknown')],[{...full,verified:false}],
  [receipt(A,'demo',names.slice(1))],
  [receipt(A,'demo',[...names.slice(1),'synthetic.txt'])],
  [receipt(A,'demo',[...names.slice(1),names[1]])],
  [{...full,artifacts:full.artifacts.map((a,i)=>i===0?{...a,receiptId:B}:a)}],
  [full,full],
 ];
 for(const receipts of bad) assert.equal(widget('05',{candidate:A},receipts).enabled('Привязать'),false,JSON.stringify(receipts));
 const dossier=widget('05',{candidate:A},[receipt(A,'demo',[...names].reverse())]);
 dossier.click('Привязать');assert.equal(dossier.read().get('file').fileName,names[0]);
 dossier.click('Смоделировать выгрузку');dossier.click('Передать на проверку');dossier.click('Вернуть на доработку');
 const reopened=widget('05',dossier.state(),[full]);assert.equal(reopened.enabled('Смоделировать выгрузку'),false);
});
test('05: only the local simulation completes after a passed print; it preserves refusal across reattachment',()=>{
 const full=receipt(A), other=receipt(B,'prepared');
 const dossier=widget('05',{candidate:A},[full,other]);
 dossier.click('Привязать');
 dossier.click('Смоделировать выгрузку');
 dossier.click('Передать на проверку');
 dossier.click('Согласовать');
 dossier.click('Собрать пакет');
 dossier.click('Печать: макет не пройден');
 assert.equal(dossier.enabled('Смоделировать передачу'),false);
 dossier.click('Печать: макет пройден');
 dossier.click('Смоделировать передачу');
 assert.equal(dossier.read().get('complete'),true);
 assert.ok(dossier.show('Не меняет решения общего пульта'));
 const next=widget('05',{...dossier.state(),candidate:B},[full,other]);
 next.click('Привязать'); next.click('Смоделировать выгрузку'); next.click('Передать на проверку'); next.click('Вернуть на доработку');
 const back=widget('05',{...next.state(),candidate:A},[full,other]); back.click('Привязать');
 const refused=widget('05',{...back.state(),candidate:B},[full,other]); refused.click('Привязать');
 assert.equal(refused.read().get('rejected'),true);
 assert.equal(refused.enabled('Согласовать'),false);
 assert.equal(refused.enabled('Собрать пакет'),false);
 assert.equal(refused.enabled('Смоделировать передачу'),false);
});
