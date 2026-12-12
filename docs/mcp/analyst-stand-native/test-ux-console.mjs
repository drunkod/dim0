/** Exercise the common receipt workflow through the native Applet compiler and action runtime. */
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'

const root=resolve(process.env.DIM0_APPLET_SOURCE)
const {compileApplet}=await import(pathToFileURL(join(root,'compile/index.ts')).href)
const {evalExpr,runHandler,makeCtx}=await import(pathToFileURL(join(root,'interpreter/index.ts')).href)
const template=readFileSync(join(process.argv[2]||'.','console.jsx'),'utf8')
const A='11111111-1111-4111-8111-111111111111'
const B='22222222-2222-4222-8222-222222222222'
const names=['impact.json','impact-report.html','impact-details.json','bsl-analysis.json','bsl-analysis.html']
const receipt=(id,mode,files=names)=>({id,mode,verified:true,label:(mode==='demo'?'Demo':'Prepared')+' · '+id,artifacts:files.map(fileName=>({fileName,receiptId:id}))})
const demo=receipt(A,'demo'), prepared=receipt(B,'prepared')
const bind='Привязать квитанцию', keep='Продолжить с привязанным прогоном', swap='Заменить прогон и начать заново'
const approve='3 · Согласовать', reject='Вернуть на доработку', first='1 · Смоделировать выгрузку', second='2 · Передать на проверку'

function harness(feed,state={}) {
 const result=compileApplet(template.replace('"receipts":[]','"receipts":'+JSON.stringify(feed)))
 assert.ok(result.ok,JSON.stringify(result))
 const tree=result.tree
 let active={...tree.scopes.state,...structuredClone(state)}
 function env() {
  const e=new Map([...Object.entries(tree.scopes.data),...Object.entries(active)])
  const vals=Object.entries(tree.scopes.derived||{}).map(([k,v])=>[k,evalExpr(v,e,makeCtx())])
  for(const [k,v] of vals)e.set(k,v)
  return e
 }
 function walk(n,e) {
  if(!n)return []
  if(n.k==='cond')return walk(evalExpr(n.test,e,makeCtx())?n.then:n.else,e)
  return n.k==='el'?[n,...(n.children||n.kids||[]).flatMap(k=>walk(k,e))]:[]
 }
 function getText(n,e) {
  if(!n)return ''
  if(n.k==='cond')return getText(evalExpr(n.test,e,makeCtx())?n.then:n.else,e)
  if(n.k==='txt')return String(n.v??evalExpr(n.x,e,makeCtx()))
  return (n.children||n.kids||[]).map(k=>getText(k,e)).join('')
 }
 function find(label) {
  const e=env()
  const b=walk(tree.root,e).filter(n=>['button','Button'].includes(n.tag)&&getText(n,e).trim()===label)
  assert.equal(b.length,1,label)
  return b[0]
 }
 function prop(n,k){return n.bind?.[k]?evalExpr(n.bind[k],env(),makeCtx()):n.props?.[k]}
 return {
  click(label){const b=find(label);assert.ok(!prop(b,'disabled'),label);active=runHandler(b.on.click,env(),active,makeCtx()).state},
  invoke(label){const b=find(label);active=runHandler(b.on.click,env(),active,makeCtx()).state},
  disabled:label=>!!prop(find(label),'disabled'),
  pressed:label=>prop(find(label),'aria-pressed'),
  status:role=>{const e=env();return walk(tree.root,e).filter(n=>prop(n,'role')===role).map(n=>getText(n,e)).join(' ')},
  state:()=>structuredClone(active),
 }
}

const fresh=harness([demo,prepared])
fresh.click(demo.label);fresh.click(bind);fresh.click(first);fresh.click(second)
assert.equal(fresh.state().step,2)
fresh.click(prepared.label)
assert.equal(fresh.state().run,A)
assert.equal(fresh.state().step,2)
assert.ok(fresh.disabled(approve)&&fresh.disabled(reject),'Review of A must pause while B is selected for preview')
for(const action of [approve,reject])fresh.invoke(action)
assert.equal(fresh.state().step,2,'Action guard must reject a stale handler as well')
assert.deepEqual(fresh.state().blacklist,[])
assert.equal(fresh.pressed(prepared.label),true)
assert.match(fresh.status('status'),/Demo.*11111111.*Prepared.*22222222/)
assert.match(fresh.status('alert'),/разные прогоны/i)

const opened=harness([demo,prepared],fresh.state())
assert.ok(opened.disabled(approve)&&opened.disabled(reject))
opened.click(keep)
assert.equal(opened.state().run,A)
assert.equal(opened.state().step,2)
opened.click(reject)
const restored=harness([demo,prepared],opened.state())
assert.deepEqual(restored.state().blacklist,[A])
assert.ok(restored.disabled(approve)&&restored.disabled(reject))
restored.click(prepared.label);restored.click(swap)
assert.equal(restored.state().run,B)
assert.equal(restored.state().step,0)
assert.equal(restored.state().rejected,false)
assert.deepEqual(restored.state().history,[{id:A,mode:'demo',step:2,rejected:true}])
restored.click(demo.label)
assert.ok(restored.disabled(swap),'Refused A cannot be restored by picking it while B is bound')
restored.click(keep)
assert.equal(restored.state().run,B)
assert.equal(restored.state().step,0)

const archive=harness([demo,prepared],{pick:B,run:A,boundMode:'demo',step:6})
archive.click(swap)
assert.deepEqual(archive.state().history,[{id:A,mode:'demo',step:6,rejected:false}])
assert.equal(archive.state().step,0)
assert.ok(archive.disabled(approve)&&archive.disabled(reject))
const retired=harness([prepared],{pick:A,run:A,boundMode:'demo',step:3})
assert.ok(retired.disabled(approve))
assert.match(retired.status('alert'),/архив/i)
assert.ok(retired.disabled(prepared.label))
retired.click('Зафиксировать архив прежнего прогона')
assert.equal(retired.state().run,'','Never send a stale bound ID in a pending state write')
retired.click(prepared.label);retired.click(bind)
assert.deepEqual(retired.state().history,[{id:A,mode:'demo',step:3,rejected:false}])

const empty=harness([])
assert.ok(empty.disabled(bind))
assert.match(empty.status('status'),/Привязка не установлена/)
const incomplete=harness([receipt(A,'demo',names.slice(0,4))])
incomplete.click(demo.label)
assert.ok(incomplete.disabled(bind))
assert.match(incomplete.status('alert'),/4\/5/)
const single=harness([demo])
single.click(demo.label);single.click(bind)
assert.match(single.status('status'),/Demo.*11111111.*5\/5/)
assert.equal(single.pressed(demo.label),true)
console.log('COMMON_CONSOLE_UX_PASS conflict, stale action guards, retry/cancel, rejection reload, archive, empty/partial/full feed')
