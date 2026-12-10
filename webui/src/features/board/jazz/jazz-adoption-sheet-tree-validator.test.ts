import {expect,it} from "vitest"
import {sheetSubpageAdoptionTailIds} from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"

type Entry=Parameters<typeof sheetSubpageAdoptionTailIds>[0][number]
type Previous=Parameters<typeof sheetSubpageAdoptionTailIds>[1][number]
const board="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const root="11111111111141118111111111111111"
const middle="22222222222242228222222222222222"
const leaf="33333333333343338333333333333333"
const other="44444444444444448444444444444444"
const node=(id:string,parent?:string,markdown="Original body"):Entry=>({kind:"node",payload:{id,graphUid:board,type:"note",version:7,style:{type:"sheet",groupIds:[]},label:{markdown:id,color:"#abcdef"},content:{markdown},...(parent?{sheetParentId:parent}:{})}})
const oldFixture=(count:number)=>count===2?[node(root,undefined,"Root\n:::page "+leaf+"\nLeaf\n:::"),node(leaf,root)]:[node(root,undefined,"Root\n:::page "+middle+"\nMiddle\n:::"),node(middle,root,"Middle\n:::page "+leaf+"\nLeaf\n:::"),node(leaf,middle)]
const versions=(rows:readonly Entry[]):Previous[]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const change=<T extends Entry>(rows:readonly T[],id:string,patch:Record<string,unknown>):T[]=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
const alias=(id:string)=>id.slice(0,8)+"-"+id.slice(8,12)+"-"+id.slice(12,16)+"-"+id.slice(16,20)+"-"+id.slice(20)
const permutations=<T,>(rows:readonly T[]):T[][]=>rows.length===0?[[]]:rows.flatMap((row,i)=>permutations(rows.filter((_,j)=>i!==j)).map(tail=>[row,...tail]))



const fifth="55555555555545558555555555555555"
const ids=[root,middle,leaf,other]
const fixtures=[
  ["chain",[undefined,root,middle,leaf]],
  ["star",[undefined,root,root,root]],
  ["mixed-depth",[undefined,root,root,middle]],
  ["nested-fork",[undefined,root,middle,middle]],
] as const
const body=(id:string)=>({markdown:"Edit "+id})
for(const [shape,parents] of fixtures){
  const first=ids.map((id,i)=>node(id,parents[i],"Original "+id))
  const previous=versions(first)
  const leaves=ids.filter(id=>!parents.some(p=>p===id))
  const check=(next:readonly Entry[],base:readonly Previous[]=previous,initial:readonly Entry[]=first)=>sheetSubpageAdoptionTailIds(initial,base,next,board)
  it("accepts every permutation of the "+shape+" tree and any single leaf",()=>{
    for(const a of permutations(first)){
      expect(check(a,previous,a)).toEqual([])
      for(const b of permutations(previous)){
        expect(check(a,b,first)).toEqual([])
        for(const id of leaves)expect(check(change(a,id,{content:body(id)}),b,first)).toEqual([id])
      }
    }
  })
  it("rejects ancestor edits, leaf switch, multi-leaf edit, and changed topology in "+shape,()=>{
    for(const id of ids.filter(id=>!leaves.includes(id))){
      expect(()=>check(change(first,id,{content:body(id)}))).toThrow(/reconciliation slice/)
      const advanced=change(previous,id,{version:2}).map(row=>row.payload.id===id?{...row,version:2}:row)
      expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
    }
    for(const id of leaves){
      const changed=change(previous,id,{version:2,content:body(id)}).map(row=>row.payload.id===id?{...row,version:2}:row)
      const restored=change(changed,id,{version:3,content:first.find(r=>r.payload.id===id)!.payload.content}).map(row=>row.payload.id===id?{...row,version:3}:row)
      expect(check(changed,changed)).toEqual([])
      expect(check(restored,restored)).toEqual([])
      expect(check(change(restored,id,{content:undefined}),restored)).toEqual([id])
      for(const sibling of leaves.filter(x=>x!==id)){
        expect(()=>check(change(restored,sibling,{content:body(sibling)}),restored)).toThrow(/reconciliation slice/)
        expect(()=>check(change(change(first,id,{content:body(id)}),sibling,{content:body(sibling)}))).toThrow(/reconciliation slice/)
      }
    }
    for(const id of ids.slice(1)){
      const original=first.find(r=>r.payload.id===id)!
      for(const parent of [undefined,id,fifth,alias(String(original.payload.sheetParentId)),...ids.filter(x=>x!==original.payload.sheetParentId)]){
        expect(()=>check(change(first,id,{sheetParentId:parent}))).toThrow(/reconciliation slice/)
      }
    }
  })
}
it("rejects disconnected cycles, second root, normalized duplicate, wrong graph, assets and over-limit fresh captures",()=>{
  const base=[node(root),node(middle,root),node(leaf,middle),node(other,leaf)]
  for(const rows of [
    change(change(base,leaf,{sheetParentId:other}),other,{sheetParentId:leaf}),
    [node(root),node(middle),node(leaf,middle),node(other,leaf)],
    change(base,other,{id:alias(leaf)}),change(base,other,{sheetParentId:fifth}),
    change(base,other,{graphUid:fifth}),change(base,other,{parentId:null}),
    change(base,other,{content:{markdown:"blob:asset"}}),
    change(base,other,{content:{markdown:":::page "+fifth}}),
    [...base,node(fifth,root)],
  ])expect(()=>sheetSubpageAdoptionTailIds(rows,versions(rows),rows,board)).toThrow(/reconciliation slice/)
  for(const count of [2,3]){
    const old=oldFixture(count)
    expect(()=>sheetSubpageAdoptionTailIds(old,versions(old),base,board)).toThrow(/reconciliation slice/)
  }
})
