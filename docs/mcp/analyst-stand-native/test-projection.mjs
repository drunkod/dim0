/** Synthetic fault injection against the same staging code, not a distributed-systems benchmark. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {names,latest,hydrate,targets,validateFeed,acceptsState,pausedSource,publishAtomically} from './projection-core.ts';
const applet=resolve(process.env.DIM0_APPLET_SOURCE);
const {validateApplet,compileApplet}=await import(pathToFileURL(join(applet,'compile/index.ts')).href);
const {evalExpr,makeCtx}=await import(pathToFileURL(join(applet,'interpreter/index.ts')).href);
const read=file=>readFileSync(file,'utf8');
const index={private:true,board:randomUUID(),sheet:randomUUID(),console:randomUUID(),mainFolder:randomUUID(),
  index:Array.from({length:24},(_,i)=>({variant:String(i+1).padStart(2,'0'),focus:randomUUID(),folder:randomUUID()}))};
const inspect=i=>targets(i,index.board,index.sheet,index.console);
for(const corrupt of [x=>x.index[15].variant='05',x=>x.index[15].focus=x.index[4].focus,x=>x.index.pop(),x=>x.board=randomUUID(),x=>x.sheet=x.console]){
  const i=structuredClone(index);corrupt(i);assert.throws(()=>inspect(i));
}
const views=inspect(index);assert.equal(views.length,11);
const template=new Map([['shared',read('console.jsx')],...views.map(v=>[v.variant,JSON.parse(read('vlad-native-'+v.variant+'.json')).nodes.find(n=>n.kind==='applet').source])]);
const make=(generation,mode='demo')=>{
 const id=randomUUID();
 return {id,generation,mode,label:(mode==='demo'?'Demo':'Prepared')+' · '+id,verified:true,
    artifacts:names.map(fileName=>({fileName,receiptId:id,bytes:10240,producer:"Статический анализ XML/BSL"}))};
};
const A=make(1),B=make(2,'prepared'),C=make(3);
const feed=[A,B],next=[C,B];
assert.equal(latest([C,A])[0].id,C.id);
assert.equal(latest([A,C])[0].id,C.id);
assert.throws(()=>latest([C,{...A,generation:3}]));
assert.throws(()=>validateFeed([]));assert.throws(()=>validateFeed([A,C]));assert.throws(()=>validateFeed([A,{...B,id:A.id}]));
for(const corrupt of [x=>x.mode='wrong',x=>x.artifacts.pop(),x=>x.artifacts[0].fileName='substituted',x=>x.artifacts[0].receiptId=B.id,x=>x.artifacts[0].bytes=0,x=>x.verified=false,x=>x.artifacts[1].fileName=x.artifacts[0].fileName]){
 const invalid=structuredClone(A);corrupt(invalid);
 assert.throws(()=>validateFeed([invalid]));
}
const compile=s=>{const check=validateApplet(s);assert.ok(check.ok,JSON.stringify(check));return compileApplet(s).tree;};
compile(pausedSource);
assert.equal(acceptsState(pausedSource,{run:A.id,step:6}),false);
for(const [id,t] of template){
 const old=hydrate(t,t,feed),newer=hydrate(t,old,next);
 compile(newer);
 assert.throws(()=>hydrate(t,newer,feed));
 assert.equal(hydrate(t,old,[],true),pausedSource);
 assert.equal(hydrate(t,pausedSource,next),newer);
 assert.equal(hydrate(t,newer,next),newer);
 assert.throws(()=>hydrate(t,'edited '+newer,next));
 assert.equal(acceptsState(newer,{run:A.id,step:6}),false);
 assert.equal(acceptsState(newer,{run:C.id,step:1}),true);
 assert.equal(acceptsState(hydrate(t,old,[A]),{run:B.id}),false);
 if(id==='shared'){
  const tree=compile(newer);
  const vars=new Map(Object.entries({...tree.scopes.data,...tree.scopes.state,run:A.id,step:6,pick:C.id}));
  const values=Object.fromEntries(Object.entries(tree.scopes.derived).map(([k,x])=>[k,evalExpr(x,vars,makeCtx())]));
  assert.equal(values.current,false);assert.equal(values.canAttach,true);
 }
}
console.log('PASS 12 native hydrated Applets, invalid/replaced/duplicate/foreign feed, stale tab and paused save');
const keys=['sheet',...template.keys()];
let store=new Map(keys.map(id=>[id,{version:1,value:'A'}]));
store.set('23',{version:9,value:'user EPF passport + console link'});
store.set('24',{version:8,value:'user plan + console link'});
const plan=after=>keys.map(id=>({id,version:store.get(id).version,before:store.get(id).value,after,kind:id==='sheet'?'sheet':'applet'}));
let canonical='A',writes=0;
async function submit(p,snapshot,fault=null){
 return publishAtomically(p,async body=>{
   const tx=structuredClone(store);await body(tx);store=tx;
 },async()=>{if(canonical!==snapshot)throw Error('newer dispatch');},async(tx,row)=>{
   if(tx.get(row.id).version!==row.version)throw Error('CAS');
 },async(tx,row)=>{
   if(row.id===fault)throw Error('CAS at '+fault);
   writes++;tx.set(row.id,{version:row.version+1,value:row.after});
 });
}
const expectAll=x=>assert.ok(keys.every(k=>store.get(k).value===x));
const older=plan('A');
await submit(plan('PAUSED'),'A');canonical='C';
await assert.rejects(submit(plan('C'),'C','16'),/CAS at 16/);
expectAll('PAUSED');
await submit(plan('C'),'C');expectAll('C');
const count=writes;await submit(plan('C'),'C');assert.equal(count,writes);
await assert.rejects(submit(older,'A'),/newer dispatch/);expectAll('C');
await assert.rejects(submit(older,'C'),/CAS/);expectAll('C');
assert.deepEqual(store.get('23'),{version:9,value:'user EPF passport + console link'});
assert.deepEqual(store.get('24'),{version:8,value:'user plan + console link'});
console.log('PASS staged fault #16: no partial result, one coherent recovery, no stale completion, idempotent retry, 23/24 untouched');
const {createDispatchGate}=await import('./projection-core.ts');
const gate=createDispatchGate();
let resume;
const pending=new Promise(resolve=>{resume=resolve;});
const refresh=(async()=>{assert.equal(gate.take(),true);try{await pending;}finally{gate.release();}})();
assert.equal(gate.take(),false,'dispatch blocked during prior reconcile');
resume();await refresh;
assert.equal(gate.take(),true);
assert.equal(gate.take(),false,'replay blocked while dispatch owns pause');
gate.release();assert.equal(gate.take(),true);
console.log('PASS reconciliation, replay and dispatch share single-process exclusion before awaiting');
