import {describe,expect,it} from "vitest"
import {sheetSubpageAdoptionTailIds} from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"

type Entry=Parameters<typeof sheetSubpageAdoptionTailIds>[0][number]
type Previous=Parameters<typeof sheetSubpageAdoptionTailIds>[1][number]
const board="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const root="11111111111141118111111111111111"
const middle="22222222222242228222222222222222"
const leaf="33333333333343338333333333333333"
const other="44444444444444448444444444444444"
const node=(id:string,parent?:string,markdown="Original body"):Entry=>({kind:"node",payload:{id,graphUid:board,type:"note",version:7,style:{type:"sheet",groupIds:[]},label:{markdown:id,color:"#abcdef"},content:{markdown},...(parent?{sheetParentId:parent}:{})}})
const fixture=(count:number)=>count===2?[node(root,undefined,"Root\n:::page "+leaf+"\nLeaf\n:::"),node(leaf,root)]:[node(root,undefined,"Root\n:::page "+middle+"\nMiddle\n:::"),node(middle,root,"Middle\n:::page "+leaf+"\nLeaf\n:::"),node(leaf,middle)]
const versions=(rows:readonly Entry[]):Previous[]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const change=<T extends Entry>(rows:readonly T[],id:string,patch:Record<string,unknown>):T[]=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
const alias=(id:string)=>id.slice(0,8)+"-"+id.slice(8,12)+"-"+id.slice(12,16)+"-"+id.slice(16,20)+"-"+id.slice(20)
const permutations=<T,>(rows:readonly T[]):T[][]=>rows.length===0?[[]]:rows.flatMap((row,i)=>permutations(rows.filter((_,j)=>i!==j)).map(tail=>[row,...tail]))

for(const count of [2,3])describe("exact Sheet promotion chain "+count,()=>{
  const initial=fixture(count),previous=versions(initial)
  const check=(next:readonly Entry[],base:readonly Previous[]=previous,first:readonly Entry[]=initial)=>sheetSubpageAdoptionTailIds(first,base,next,board)
  it("accepts every input order, unchanged and body-only change",()=>{
    for(const a of permutations(initial))for(const b of permutations(previous))for(const c of permutations(initial)){
      expect(check(c,b,a)).toEqual([])
      expect(check(change(c,leaf,{content:{markdown:"New leaf"}}),b,a)).toEqual([leaf])
    }
  })
  it("allows leaf body clear, later edit and sequence-only replay",()=>{
    expect(check(change(initial,leaf,{content:undefined}))).toEqual([leaf])
    const base=change(previous,leaf,{content:{markdown:"Committed leaf"},version:2}).map(row=>row.payload.id===leaf?{...row,version:2}:row)
    expect(check(base,base)).toEqual([])
    expect(check(change(initial,leaf,{content:{markdown:"Second edit"}}),base)).toEqual([leaf])
  })
  const ancestors=count===2?[root]:[root,middle]
  for(const id of ancestors)it("rejects ancestor edits and baseline advance "+id,()=>{
    for(const patch of [{content:{markdown:"New ancestor"}},{label:{markdown:"Renamed"}},{style:{type:"sheet",groupIds:[other]}},{properties:{x:1}}]){
      expect(()=>check(change(initial,id,patch))).toThrow(/reconciliation slice/)
      expect(()=>check(initial,change(previous,id,patch))).toThrow(/reconciliation slice/)
    }
    const advanced=change(previous,id,{version:2}).map(row=>row.payload.id===id?{...row,version:2}:row)
    expect(()=>check(initial,advanced)).toThrow(/reconciliation slice/)
  })
  it("rejects malformed, branched, cyclic, aliased or enlarged captures and non-body leaf changes",()=>{
    const parent=count===2?root:middle
    const invalid=[
      change(initial,leaf,{sheetParentId:alias(parent)}),change(initial,leaf,{sheetParentId:leaf}),
      change(initial,leaf,{sheetParentId:other}),change(initial,leaf,{parentId:null}),
      change(initial,leaf,{id:alias(parent)}),change(initial,leaf,{id:parent}),
      change(initial,leaf,{graphUid:other}),change(initial,leaf,{deletedAt:"now"}),
      change(initial,leaf,{label:{markdown:"New leaf title"}}),
      change(initial,leaf,{content:{markdown:"New body",language:"plain"}}),
      change(initial,leaf,{content:{markdown:":::page "+other}}),
      change(initial,leaf,{content:{markdown:"asset:invalid"}}),
      change(initial,leaf,{content:{markdown:"x".repeat(16001)}}),
      change(initial,leaf,{style:{type:"sheet",groupIds:[other]}}),
      initial.map(row=>row.payload.id===leaf?{...row,kind:"link" as const}:row),
      [...initial,node(other,parent)],initial.slice(0,-1),
      ...(count===3?[change(initial,leaf,{sheetParentId:root}),change(initial,middle,{sheetParentId:leaf})]:[]),
    ]
    for(const next of invalid)expect(()=>check(next)).toThrow(/reconciliation slice/)
    // Initial admission now supports two siblings; preserve the frozen
    // pair expansion rejection above, and use five records for the
    // over-limit fresh capture.
    const fifth="55555555555545558555555555555555"
    const extra=count===2?[...initial,node(other,parent),node(middle,parent),node(fifth,parent)]:[...initial,node(other,parent),node(fifth,parent)]
    for(const malformed of [change(initial,leaf,{sheetParentId:alias(parent)}),change(initial,leaf,{id:alias(parent)}),extra]){
      expect(()=>check(malformed,versions(malformed),malformed)).toThrow(/reconciliation slice/)
    }
  })
  it("cannot forge acknowledged baseline or change chain identity",()=>{
    expect(()=>check(initial,change(previous,leaf,{content:{markdown:"Forged v1 body"}}))).toThrow(/reconciliation slice/)
    const newId=change(initial,leaf,{id:other})
    expect(()=>check(newId,versions(newId))).toThrow(/reconciliation slice/)
    if(count===3){
      const swapped=change(change(initial,middle,{sheetParentId:leaf}),leaf,{sheetParentId:root})
      expect(()=>check(swapped,versions(swapped))).toThrow(/reconciliation slice/)
    }
  })
})
it("does not convert a frozen pair into a triple or collapse a triple to a pair",()=>{
  const pair=fixture(2),triple=fixture(3)
  expect(()=>sheetSubpageAdoptionTailIds(pair,versions(pair),triple,board)).toThrow(/reconciliation slice/)
  expect(()=>sheetSubpageAdoptionTailIds(triple,versions(triple),pair,board)).toThrow(/reconciliation slice/)
})
