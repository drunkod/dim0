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
const outerId="88888888888848888888888888888888"
const outer:Entry={...folder,payload:{...folder.payload,id:outerId,label:{markdown:"Outer folder"}}}
const six:Entry[]=[...oldShape,...[node(third),secondConnector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
const first:Entry[]=[...six.map(row=>row.payload.id===folderId?{...row,payload:{...row.payload,parentId:outerId}}:row),outer]
const versions=(rows:readonly Entry[]):Previous[]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const change=<T extends Entry>(rows:readonly T[],id:string,patch:Record<string,unknown>):T[]=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
const alias=(id:string)=>id.slice(0,8)+"-"+id.slice(8,12)+"-"+id.slice(12,16)+"-"+id.slice(16,20)+"-"+id.slice(20)
const base=versions(first)
const check=(next:readonly Entry[],previous:readonly Previous[]=base,initial:readonly Entry[]=first)=>linkedAdoptionTailIds(initial,previous,next,board)
const edit=(rows:readonly Entry[],id:string,markdown:string)=>change(rows,id,{content:{markdown}})
const pair=(a:string,b:string)=>edit(edit(first,a,"Edited A"),b,"Edited B")
it("admits the exact nested folder tree independently of array order",()=>{
  for(const rows of [first,[...first].reverse(),[outer,...first.filter(row=>row.payload.id!==outerId)]]){
    expect(check(rows,versions(rows),rows)).toEqual([])
    expect(new Set(check(pair(root,middle),versions(rows),rows))).toEqual(new Set([root,middle]))
  }
  expect(check(six,versions(six),six)).toEqual([])
  expect(()=>check(first,versions(six),six)).toThrow(/reconciliation slice/)
  expect(()=>check(six,base,first)).toThrow(/reconciliation slice/)
})
it("rejects ambiguous roots, aliases, cycles, missing parents and split graph admission",()=>{
  for(const rows of [
    change(first,folderId,{parentId:null}),change(first,folderId,{parentId:outerId.toUpperCase()+"x"}),
    change(first,folderId,{parentId:alias(outerId)}),change(first,folderId,{parentId:other}),
    change(first,outerId,{parentId:folderId}),change(first,outerId,{parentId:outerId}),
    change(first,outerId,{id:alias(folderId)}),change(first,root,{parentId:outerId}),
    change(first,third,{parentId:null}),change(first,leaf,{parentId:outerId}),
    change(first,secondLink,{parentId:outerId}),change(first,secondLink,{target:outerId}),
    change(first,secondLink,{source:root,target:middle}),change(first,secondLink,{target:alias(third)}),
    change(first,secondLink,{properties:{startPoint:anchor(0,0),endPoint:{...anchor(1,1),isLocalOffset:false}}}),
    [...first,node(other)],first.filter(row=>row.payload.id!==outerId),
  ])expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
})
it("locks both folders and both connector payloads in all snapshots",()=>{
  for(const [id,patch] of [[outerId,{label:{markdown:"Renamed outer"}}],[folderId,{label:{markdown:"Renamed inner"}}],
    [outerId,{content:{markdown:"Folder edit"}}],[folderId,{parentId:null}],[root,{parentId:outerId}],
    [leaf,{properties:{startPoint:anchor(5,5),endPoint:anchor(1,1)}}],[secondLink,{style:{strokeColor:"#123456"}}]] as const){
    expect(()=>check(change(first,id,patch))).toThrow(/reconciliation slice/)
    expect(()=>check(first,change(base,id,patch))).toThrow(/reconciliation slice/)
  }
  for(const id of [outerId,folderId,leaf,secondLink]){
    const advanced=change(base,id,{version:2}).map(row=>row.payload.id===id?{...row,version:2}:row)
    expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
  }
})
for(const [a,b,c] of [[root,middle,third],[root,third,middle],[middle,third,root]])it("retains the acknowledged pair, not body values "+a,()=>{
  const edited=pair(a,b)
  expect(new Set(check(edited))).toEqual(new Set([a,b]))
  const committed:Previous[]=edited.map(row=>{const version=[a,b].includes(String(row.payload.id))?2:1;return {...row,version,payload:{...row.payload,version}}})
  expect(check(committed,committed)).toEqual([])
  expect(check(edit(committed,a,"Later A"),committed)).toEqual([a])
  expect(check(edit(committed,b,"Later B"),committed)).toEqual([b])
  const restored:Previous[]=committed.map(row=>[a,b].includes(String(row.payload.id))?{...row,version:3,payload:{...row.payload,version:3,content:{markdown:"Original body"}}}:row)
  expect(check(restored,restored)).toEqual([])
  expect(()=>check(edit(restored,c,"Late outsider"),restored)).toThrow(/reconciliation slice/)
  expect(()=>check(edit(edited,c,"Third participant"))).toThrow(/reconciliation slice/)
  const single=change(base,a,{version:2}).map(row=>row.payload.id===a?{...row,version:2}:row)
  expect(()=>check(edit(single,b,"Late second"),single)).toThrow(/reconciliation slice/)
})
