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


const fixture=()=>[node(root,undefined,"Root\n:::page "+middle+"\nFirst\n:::\n:::page "+leaf+"\nSecond\n:::"),node(middle,root,"First sibling"),node(leaf,root,"Second sibling")]
const first=fixture(),base=versions(first)
const check=(next:readonly Entry[],previous:readonly Previous[]=base,initial:readonly Entry[]=first)=>sheetSubpageAdoptionTailIds(initial,previous,next,board)
const body=(id:string)=>first.find(r=>r.payload.id===id)!.payload.content
const changed=<T extends Entry>(rows:readonly T[],id:string,value:unknown)=>change(rows,id,{content:value})
const advance=(rows:readonly Previous[],id:string,version:number,value:unknown)=>changed(rows,id,value).map(row=>row.payload.id===id?{...row,version,payload:{...row.payload,version}}:row)
it("both sibling IDs remain exact for all permutations; either one can be the first participant",()=>{
  for(const a of permutations(first))for(const b of permutations(base))for(const c of permutations(first)){
    expect(check(c,b,a)).toEqual([])
    for(const id of [middle,leaf])expect(check(changed(c,id,{markdown:"New body"}),b,a)).toEqual([id])
  }
})
for(const id of [middle,leaf])it("acknowledged participant stays fixed after clear or restore "+id,()=>{
  const sibling=id===middle?leaf:middle
  const committed=advance(base,id,2,{markdown:"Committed"})
  expect(check(committed,committed)).toEqual([])
  expect(check(changed(committed,id,undefined),committed)).toEqual([id])
  expect(check(changed(committed,id,body(id)),committed)).toEqual([id])
  const restored=advance(committed,id,3,body(id))
  expect(check(restored,restored)).toEqual([])
  expect(check(changed(restored,id,{markdown:"Again"}),restored)).toEqual([id])
  expect(()=>check(changed(restored,sibling,{markdown:"Switch participant"}),restored)).toThrow(/reconciliation slice/)
  expect(()=>check(changed(committed,sibling,{markdown:"Switch participant"}),committed)).toThrow(/reconciliation slice/)
  const forged=advance(restored,sibling,2,body(sibling))
  expect(()=>check(forged,forged)).toThrow(/reconciliation slice/)
})
it("rejects two changed leaves in the first tail, forged baseline and root changes",()=>{
  const both=changed(changed(first,middle,{markdown:"Edit A"}),leaf,{markdown:"Edit B"})
  expect(()=>check(both)).toThrow(/reconciliation slice/)
  const forged=changed(base,middle,{markdown:"Forged v1"})
  expect(()=>check(first,forged)).toThrow(/reconciliation slice/)
  for(const patch of [{content:{markdown:"Root edit"}},{label:{markdown:"Renamed"}},{style:{type:"sheet",groupIds:[other]}}]){
    expect(()=>check(change(first,root,patch))).toThrow(/reconciliation slice/)
    expect(()=>check(first,change(base,root,patch))).toThrow(/reconciliation slice/)
  }
  expect(()=>check(first,advance(base,root,2,body(root)))).toThrow(/reconciliation slice/)
})
it("rejects aliases, missing and changed links, extra records, illegal body and metadata on either sibling",()=>{
  for(const id of [middle,leaf]){
    const sibling=id===middle?leaf:middle
    for(const patch of [
      {sheetParentId:alias(root)},{sheetParentId:sibling},{sheetParentId:id},{sheetParentId:other},{parentId:null},
      {id:alias(sibling)},{id:sibling},{graphUid:other},{deletedAt:"now"},
      {label:{markdown:"Renamed"}},{content:{markdown:":::page "+other}},
      {content:{markdown:"blob:asset"}},{content:{markdown:"x".repeat(16001)}},
      {content:{markdown:"New body",language:"plain"}},{style:{type:"sheet",groupIds:[other]}},
    ])expect(()=>check(change(first,id,patch))).toThrow(/reconciliation slice/)
    const malformed=change(first,id,{id:alias(sibling)})
    expect(()=>check(malformed,versions(malformed),malformed)).toThrow(/reconciliation slice/)
  }
  const four=[...first,node(other,root)]
  const five=[...four,node("55555555555545558555555555555555",root)]
  expect(()=>check(five,versions(five),five)).toThrow(/reconciliation slice/)
  expect(()=>check(four)).toThrow(/reconciliation slice/)
  expect(()=>check(first.slice(0,2))).toThrow(/reconciliation slice/)
})
it("does not convert a frozen straight pair or chain into siblings or the reverse",()=>{
  for(const count of [2,3]){
    const chain=oldFixture(count)
    expect(()=>check(first,versions(chain),chain)).toThrow(/reconciliation slice/)
    expect(()=>check(chain)).toThrow(/reconciliation slice/)
  }
})
