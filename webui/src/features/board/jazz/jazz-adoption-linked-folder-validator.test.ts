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
const first=[folder,...[node(root),node(middle),connector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
const versions=(rows:readonly Entry[]):Previous[]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const change=<T extends Entry>(rows:readonly T[],id:string,patch:Record<string,unknown>):T[]=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
const alias=(id:string)=>id.slice(0,8)+"-"+id.slice(8,12)+"-"+id.slice(12,16)+"-"+id.slice(16,20)+"-"+id.slice(20)
const permutations=<T,>(rows:readonly T[]):T[][]=>rows.length===0?[[]]:rows.flatMap((row,i)=>permutations(rows.filter((_,j)=>i!==j)).map(tail=>[row,...tail]))
const base=versions(first)
const check=(next:readonly Entry[],previous:readonly Previous[]=base,initial:readonly Entry[]=first)=>linkedAdoptionTailIds(initial,previous,next,board)
it("accepts every input order and either single note without changing the connector",()=>{
  for(const a of permutations(first))for(const [b,c] of [[base,first],[base.slice().reverse(),first.slice().reverse()]] as const){
    expect(check(c,b,a)).toEqual([])
    for(const id of [root,middle])expect(check(change(c,id,{content:{markdown:"Edited"}}),b,a)).toEqual([id])
  }
})
for(const id of [root,middle])it("keeps the acknowledged participant fixed even after clear and restore "+id,()=>{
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
it("rejects any changed connector payload, endpoint reversal, version, note metadata and two edited notes",()=>{
  for(const patch of [{source:middle,target:root},{label:{markdown:"Changed"}},{style:{strokeColor:"#123456"}},{properties:{startPoint:anchor(10,0),endPoint:anchor(0,40)}}]){
    expect(()=>check(change(first,leaf,patch))).toThrow(/reconciliation slice/)
    expect(()=>check(first,change(base,leaf,patch))).toThrow(/reconciliation slice/)
  }
  const advanced=change(base,leaf,{version:2}).map(row=>row.kind==="link"?{...row,version:2}:row)
  expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
  expect(()=>check(change(change(first,root,{content:{markdown:"A"}}),middle,{content:{markdown:"B"}}))).toThrow(/reconciliation slice/)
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
  const original=first.slice(1).map(row=>{
    const payload={...row.payload};delete payload.parentId;return {...row,payload}
  })
  const prior=versions(original)
  expect(check(original,prior,original)).toEqual([])
  expect(check(change(original,middle,{content:{markdown:"Old root edit"}}),prior,original)).toEqual([middle])
  expect(()=>check(first,prior,original)).toThrow(/reconciliation slice/)
  expect(()=>check(original,base,first)).toThrow(/reconciliation slice/)
  for(const id of [root,middle,leaf])expect(()=>check(change(first,id,{parentId:other}))).toThrow(/reconciliation slice/)
})
