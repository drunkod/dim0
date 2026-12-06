import {expect,it} from "vitest"
import {linkedAdoptionTailIds} from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"

type Entry=Parameters<typeof linkedAdoptionTailIds>[0][number]
type Previous=Parameters<typeof linkedAdoptionTailIds>[1][number]
const board="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const root="11111111111141118111111111111111"
const middle="22222222222242228222222222222222"
const leaf="33333333333343338333333333333333"
const other="44444444444444448444444444444444"
const node=(id:string,parent?:string,markdown="Original body"):Entry=>({kind:"node",payload:{id,graphUid:board,type:"note",version:7,style:{type:"sheet",groupIds:[]},label:{markdown:id,color:"#abcdef"},content:{markdown},...(parent?{sheetParentId:parent}:{})}})

const anchor=(x:number,y:number)=>({type:"position",isLocalOffset:true,position:{x,y}})
const connector:Entry={kind:"link",payload:{id:leaf,type:"link",graphUid:board,version:7,source:root,target:middle,style:{groupIds:[],strokeColor:"#abcdef"},label:{markdown:"Connection"},properties:{startPoint:anchor(100,30),endPoint:anchor(0,40),edgeControlPoint:{type:"position"}}}}
const folderId="55555555555545558555555555555555"
const folder:Entry={kind:"node",payload:{id:folderId,graphUid:board,type:"note",version:7,style:{type:"folder",groupIds:[]},label:{markdown:"Original folder",color:"#abcdef"}}}
const third="66666666666646668666666666666666"
const secondLink="77777777777747778777777777777777"
const secondConnector:Entry={...connector,payload:{...connector.payload,id:secondLink,source:middle,target:third,label:{markdown:"Second connector"}}}
const oldShape:Entry[]=[folder,...[node(root),node(middle),connector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
const first:Entry[]=[...oldShape,...[node(third),secondConnector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
const versions=(rows:readonly Entry[]):Previous[]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const change=<T extends Entry>(rows:readonly T[],id:string,patch:Record<string,unknown>):T[]=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
const alias=(id:string)=>id.slice(0,8)+"-"+id.slice(8,12)+"-"+id.slice(12,16)+"-"+id.slice(16,20)+"-"+id.slice(20)
const permutations=<T,>(rows:readonly T[]):T[][]=>rows.length===0?[[]]:rows.flatMap((row,i)=>permutations(rows.filter((_,j)=>i!==j)).map(tail=>[row,...tail]))
const base=versions(first)
const check=(next:readonly Entry[],previous:readonly Previous[]=base,initial:readonly Entry[]=first)=>linkedAdoptionTailIds(initial,previous,next,board)
for(const reversed of [false,true])for(const id of [null,root,middle,third])it("accepts all 720 initial orders; reversed="+reversed+"; participant="+String(id),()=>{
  const b=reversed?base.slice().reverse():base
  const c=reversed?first.slice().reverse():first
  const next=id===null?c:change(c,id,{content:{markdown:"Edited"}})
  for(const a of permutations(first))expect(check(next,b,a)).toEqual(id===null?[]:[id])
})
for(const id of [root,middle,third])it("keeps the acknowledged participant fixed even after clear and restore "+id,()=>{
  const sibling=id===root?middle:root
  const advance=(v:number,content:unknown)=>change(base,id,{version:v,content}).map(row=>row.payload.id===id?{...row,version:v}:row)
  const committed=advance(2,{markdown:"New"})
  const restored=advance(3,{markdown:"Original body"})
  expect(check(committed,committed)).toEqual([])
  expect(check(change(committed,id,{content:undefined}),committed)).toEqual([id])
  expect(check(restored,restored)).toEqual([])
  expect(()=>check(change(restored,sibling,{content:{markdown:"Switch"}}),restored)).toThrow(/reconciliation slice/)
})
it("rejects malformed initial links and aliases, absent or floating anchors, extra nodes and mixed nested captures",()=>{
  for(const patch of [
    {source:other},{target:other},{source:alias(root)},{source:""},{target:root},{source:leaf},
    {id:alias(root)},{parentId:null},{parentId:other},{parentId:alias(folderId)},{parentId:root},{graphUid:other},{deletedAt:"now"},
    {properties:{startPoint:anchor(0,0),endPoint:{...anchor(1,1),isLocalOffset:false}}},
    {properties:{startPoint:anchor(Infinity,0),endPoint:anchor(1,1)}},
    {properties:{}},{style:{groupIds:[other]}},{label:{markdown:"asset:invalid"}},
  ]){
    const rows=change(first,leaf,patch)
    expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
  }
  for(const rows of [[...first,node(other)],first.slice(0,3),change(first,middle,{sheetParentId:root}),change(first,middle,{parentId:root}),
    change(first,middle,{parentId:null}),change(first,root,{parentId:alias(folderId)}),change(first,folderId,{parentId:root}),
    change(first,folderId,{style:{type:"sheet"}}),change(first,folderId,{id:alias(root)}),change(first,folderId,{label:{markdown:"blob:asset"}})])
    expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
})
it("rejects any changed connector payload, endpoint reversal, version, note metadata and three edited notes",()=>{
  for(const patch of [{source:middle,target:root},{label:{markdown:"Changed"}},{style:{strokeColor:"#123456"}},{properties:{startPoint:anchor(10,0),endPoint:anchor(0,40)}}]){
    expect(()=>check(change(first,leaf,patch))).toThrow(/reconciliation slice/)
    expect(()=>check(first,change(base,leaf,patch))).toThrow(/reconciliation slice/)
  }
  const advanced=change(base,leaf,{version:2}).map(row=>row.kind==="link"?{...row,version:2}:row)
  expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
  expect(()=>check(change(change(change(first,root,{content:{markdown:"A"}}),middle,{content:{markdown:"B"}}),third,{content:{markdown:"C"}}))).toThrow(/reconciliation slice/)
  for(const patch of [{label:{markdown:"Changed title"}},{content:{markdown:":::page "+other}},{content:{markdown:"blob:asset"}},{content:{markdown:"x".repeat(16001)}}])
    expect(()=>check(change(first,root,patch))).toThrow(/reconciliation slice/)
  expect(()=>check(first,versions(first.slice(0,2)),first.slice(0,2))).toThrow(/reconciliation slice/)
})

it("folder is immutable in every field and cannot be the edited participant",()=>{
  for(const patch of [{label:{markdown:"New folder name"}},{content:{markdown:"Folder body"}},{properties:{nodePosition:{position:{x:1,y:2}}}},{style:{type:"folder",strokeColor:"#123456"}},{createdAt:"changed"},{parentId:root}]){
    expect(()=>check(change(first,folderId,patch))).toThrow(/reconciliation slice/)
    expect(()=>check(first,change(base,folderId,patch))).toThrow(/reconciliation slice/)
  }
  const bumped=change(base,folderId,{version:2}).map(row=>row.payload.id===folderId?{...row,version:2}:row)
  expect(()=>check(first,bumped)).toThrow(/reconciliation slice/)
})
it("retains old root linked capture and forbids root-to-folder frozen expansion",()=>{
  const original=oldShape.slice(1).map(row=>{
    const payload={...row.payload};delete payload.parentId;return {...row,payload}
  })
  const prior=versions(original)
  expect(check(original,prior,original)).toEqual([])
  expect(check(change(original,middle,{content:{markdown:"Old root edit"}}),prior,original)).toEqual([middle])
  expect(()=>check(first,prior,original)).toThrow(/reconciliation slice/)
  expect(()=>check(original,base,first)).toThrow(/reconciliation slice/)
  for(const id of [root,middle,leaf])expect(()=>check(change(first,id,{parentId:other}))).toThrow(/reconciliation slice/)
})

it("rejects disconnected third note, duplicate or reversed endpoint pair, wrong folder, extra or missing link",()=>{
  for(const patch of [
    {source:root,target:middle},{source:middle,target:root},{source:third,target:third},
    {source:other},{target:alias(third)},{target:folderId},{parentId:null},{parentId:other},{parentId:alias(folderId)},
    {id:alias(leaf)},{properties:{startPoint:anchor(0,0),endPoint:{...anchor(1,1),isLocalOffset:false}}},
  ]){
    const rows=change(first,secondLink,patch)
    expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
  }
  const badShapes=[first.filter(r=>r.payload.id!==secondLink),first.filter(r=>r.payload.id!==third),
    change(first,third,{parentId:other}),change(first,third,{parentId:null}),change(first,third,{sheetParentId:middle})]
  for(const rows of badShapes)expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
  const withoutFolder=first.slice(1).map(row=>{const payload={...row.payload};delete payload.parentId;return {...row,payload}})
  expect(()=>check(withoutFolder,versions(withoutFolder),withoutFolder)).toThrow(/reconciliation slice/)
})
it("accepts either direction and any middle vertex, but never changes a frozen connector",()=>{
  for(const [a,b,c] of [[root,middle,third],[root,third,middle],[middle,root,third]]){
    for(const reversed of [false,true]){
      const rows=change(change(first,leaf,{source:reversed?b:a,target:reversed?a:b}),secondLink,{source:reversed?c:b,target:reversed?b:c})
      expect(check(rows,versions(rows),rows)).toEqual([])
    }
  }
  for(const patch of [{source:root,target:third},{source:third,target:middle},{label:{markdown:"Renamed second"}},{style:{groupIds:[],strokeColor:"#222222"}},{properties:{startPoint:anchor(5,0),endPoint:anchor(0,40)}}]){
    expect(()=>check(change(first,secondLink,patch))).toThrow(/reconciliation slice/)
    expect(()=>check(first,change(base,secondLink,patch))).toThrow(/reconciliation slice/)
  }
  const advanced=change(base,secondLink,{version:2}).map(row=>row.payload.id===secondLink?{...row,version:2}:row)
  expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
})
it("retains old four-record shape and freezes the exact admitted count",()=>{
  const prior=versions(oldShape)
  expect(check(oldShape,prior,oldShape)).toEqual([])
  expect(check(change(oldShape,root,{content:{markdown:"Old folder edit"}}),prior,oldShape)).toEqual([root])
  expect(()=>check(first,prior,oldShape)).toThrow(/reconciliation slice/)
  expect(()=>check(oldShape,base,first)).toThrow(/reconciliation slice/)
})

// The initial content-bearing tail may select any two notes. Subsequent
// tails use the receipt-fenced canonical versions, never current text,
// to recover the exact acknowledged participant set.
for(const [a,b,c] of [[root,middle,third],[root,third,middle],[middle,third,root]])it("locks exact acknowledged pair "+a+" "+b,()=>{
  const edited=change(change(first,a,{content:{markdown:"A"}}),b,{content:{markdown:"B"}})
  const order=[a,b].sort((x,y)=>first.findIndex(r=>r.payload.id===x)-first.findIndex(r=>r.payload.id===y))
  expect(check(edited)).toEqual(order)
  expect(check(edited.slice().reverse(),base.slice().reverse(),first.slice().reverse())).toEqual([...order].reverse())
  const committed:Previous[]=edited.map(row=>{const version=[a,b].includes(String(row.payload.id))?2:1;return {...row,version,payload:{...row.payload,version}}})
  expect(check(committed,committed)).toEqual([])
  expect(check(change(committed,a,{content:{markdown:"A later"}}),committed)).toEqual([a])
  expect(check(change(committed,b,{content:undefined}),committed)).toEqual([b])
  const restored=committed.map(row=>[a,b].includes(String(row.payload.id))?{...row,version:3,payload:{...row.payload,version:3,content:{markdown:"Original body"}}}:row)
  expect(check(restored,restored)).toEqual([])
  expect(check(change(change(restored,a,{content:{markdown:"Later A"}}),b,{content:{markdown:"Later B"}}),restored)).toEqual(order)
  expect(()=>check(change(restored,c,{content:{markdown:"Late outsider"}}),restored)).toThrow(/reconciliation slice/)
  const single=change(base,a,{version:2,content:{markdown:"Original body"}}).map(row=>row.payload.id===a?{...row,version:2}:row)
  expect(()=>check(change(single,b,{content:{markdown:"Late second"}}),single)).toThrow(/reconciliation slice/)
  expect(()=>check(change(edited,secondLink,{style:{strokeColor:"#111111"}}))).toThrow(/reconciliation slice/)
})
it("does not extend the older three- or four-record linked contracts",()=>{
  for(const rows of [oldShape,oldShape.slice(1).map(row=>{const payload={...row.payload};delete payload.parentId;return {...row,payload}})]){
    const both=change(change(rows,root,{content:{markdown:"A"}}),middle,{content:{markdown:"B"}})
    expect(()=>check(both,versions(rows),rows)).toThrow(/reconciliation slice/)
  }
})
