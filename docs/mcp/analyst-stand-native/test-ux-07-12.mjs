/** Candidate identity, cancellation, archive and status checks against native DIM0 JSX. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {setup} from './test-06-09.mjs';
import {acceptsState,hydrate,names} from './projection-core.ts';

const A='11111111-1111-4111-8111-111111111111', B='22222222-2222-4222-8222-222222222222';
const feed=[['demo',A],['prepared',B]].map(([mode,id],i)=>({mode,id,label:(i?'Prepared':'Demo')+' · '+id,verified:true,generation:i+1,artifacts:names.map((fileName,j)=>({fileName,receiptId:id,bytes:1000,producer:j<3?'Portable Pipeline 0.1':'BSL Lexical Analyzer'}))}));
const run=(id,state={})=>setup(id,state,feed);
const cases={
  7(){
    const a=run(7,{stage:1,view:1});
    a.change('v07-receipt',A);
    a.click('Указать квитанцию и перейти к отчётам');
    a.change('v07-summary','Сохранить этот вывод');
    a.click('Отменить незавершённый проход и сменить квитанцию');
    assert.equal(a.state().analyst,'Сохранить этот вывод','opening a confirmation must not lose the draft');
    const b=run(7,a.state());
    b.click('Отмена');
    assert.equal(b.state().analyst,'Сохранить этот вывод');
    b.click('Отменить незавершённый проход и сменить квитанцию');
    b.click('Подтвердить смену прогона');
    assert.deepEqual(b.state().archived,[]);
    b.change('v07-verified',A);
    b.click('Указать квитанцию и перейти к отчётам');
    assert.equal(b.state().linked,A);
  },
  8(){
    const a=run(8,{mode:'demo',draftReceipt:A,receipt:A,boundMode:'demo',stage:1,decision:'rejected',blacklist:[A],finding:'Вывод',criterion:'Критерий',evidence:'BSL · 1',reason:'Причина',refusals:[{id:A,mode:'demo',evidence:'BSL · 1',finding:'Вывод',criterion:'Критерий',reason:'Причина'}]});
    a.change('v08-receipt',A+' ');
    assert.equal(a.state().reason,'Причина');
    a.change('v08-receipt',A.slice(1));
    assert.equal(a.state().finding,'Вывод','editing a receipt to an invalid ID must not erase the finding');
    const b=run(8,a.state());
    assert.equal(b.disabled('Отправить макет заявки'),true);
    b.click('Вернуться к текущей квитанции');
    assert.equal(b.state().reason,'Причина');
    assert.equal(b.state().finding,'Вывод');
    assert.equal(b.state().criterion,'Критерий');
    assert.equal(b.state().evidence,'BSL · 1');
    b.change('v08-mode','prepared');
    b.change('v08-verified',B);
    assert.equal(b.state().receipt,A);
    b.click('Заменить прогон и начать с нового вывода');
    assert.equal(b.state().receipt,B);
    assert.equal(b.state().finding,'');
    assert.equal(b.state().refusals[0].reason,'Причина');
  },
  9(){
    const a=run(9);
    a.change('v09-receipt',A);
    a.click('Зафиксировать сверенный ID');
    a.change('v09-note','Диагноз A');
    a.click('Подтвердить сверку пяти отчётов');
    a.change('v09-reason','Не тот отчёт');
    a.click('Согласовать макет');
    assert.equal(a.state().verdict,'pending');
    const b=run(9,a.state());
    b.click('Отмена');
    assert.equal(b.state().reason,'Не тот отчёт');
    b.click('Согласовать макет');
    b.click('Согласовать без причины отказа');
    assert.equal(b.state().reason,'');
    for(const button of ['Собрать макет пакета','Зафиксировать макет проверки','Завершить учебную передачу','Новый прогон без переноса решения'])b.click(button);
    b.change('v09-mode','prepared');
    b.change('v09-verified',B);
    b.click('Зафиксировать сверенный ID');
    b.change('v09-note','Диагноз B');
    b.click('Подтвердить сверку пяти отчётов');
    b.change('v09-reason','Неверный объект');
    b.click('Отклонить');
    assert.equal(b.disabled('Собрать макет пакета'),true);
    b.click('Новый прогон без переноса решения');
    assert.deepEqual(b.state().history.map(r=>[r.id,r.verdict,r.lastStep]),[[A,'approved','передача'],[B,'rejected','решение']]);
  },
  10(){
    const a=run(10);
    a.click('Подготовленные XML/BSL');
    a.change('v10-receipt',B);
    a.click('Я сверил квитанцию и 5 файлов в Sheet');
    a.click('Подготовленные XML/BSL');
    assert.equal(a.state().checked,true);
    assert.equal(a.attr('Подготовленные XML/BSL','aria-pressed'),true);
    assert.equal(a.attr('Демо','aria-pressed'),false);
    a.click('Демо');
    assert.equal(a.state().checked,false);
    assert.match(a.text(),/Требуется ручная сверка/);
  },
  11(){
    for(const [stage,rejected,why,expected] of [[2,false,'','черновик'],[3,false,'','на согласовании'],[4,false,'','принято'],[2,true,'Не тот объект','возвращено на доработку · Не тот объект']]){
      const a=run(11,{stage,rejected,why,summary:'Вывод',receipt:A,five:true});
      a.click('Показать краткий итог');
      assert.ok(run(11,a.state()).text().replace(/ +/g,' ').includes('Учебное решение: '+expected),expected);
    }
  },
  12(){
    const a=run(12,{exported:true,receipt:A,boundMode:'demo',draftReceipt:A,seenAll:true,decision:'approved',finding:'Принятый вывод',packed:true,printed:true,delivered:true,refusals:[{receipt:A,mode:'demo',text:'Старый вывод',reason:'Отказ'}]});
    a.change('n12-receipt',A+' ');
    assert.equal(a.state().delivered,true);
    assert.equal(a.state().finding,'Принятый вывод');
    a.change('n12-receipt',B);
    a.change('n12-mode','prepared');
    const b=run(12,a.state());
    assert.equal(b.disabled('Подтвердить замену прогона'),true);
    b.click('Отмена замены');
    assert.deepEqual([b.state().receipt,b.state().mode,b.state().delivered,b.state().finding],[A,'demo',true,'Принятый вывод']);
    b.change('n12-receipt',B);
    b.change('n12-mode','prepared');
    b.change('n12-five',true);
    b.click('Подтвердить замену прогона');
    assert.deepEqual([b.state().receipt,b.state().boundMode,b.state().delivered,b.state().finding],[B,'prepared',false,'']);
    assert.equal(b.state().refusals[0].reason,'Отказ');
  },
};
let failed=0;
for(const [id,test] of Object.entries(cases)){
  try{test();console.log('UX_PASS',id);}catch(e){++failed;console.error('UX_FAIL',id,e.message);}
}
if(failed) process.exitCode=1;
else {
  for(const n of [7,8,9]){
    const src=JSON.parse(readFileSync(join(resolve(process.argv[2]||'.'),'vlad-native-0'+n+'.json'),'utf8')).nodes.find(n=>n.kind==='applet').source;
    const projected=hydrate(src,src,feed);
    const draft=n===7?{linked:A,receipt:B}:n===8?{receipt:A,draftReceipt:B}:{receipt:'',receiptInput:B};
    assert.ok(acceptsState(projected,draft),n+' draft rejected at persistence layer');
    console.log('UX_PROJECTED_PASS',n,projected.length);
  }
}
