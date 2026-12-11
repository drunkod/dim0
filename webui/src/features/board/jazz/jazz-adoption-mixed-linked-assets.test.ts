import {expect,it} from "vitest"
import {linkedAdoptionWithFrozenImagesTailIds} from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"

type Entry=Parameters<typeof linkedAdoptionWithFrozenImagesTailIds>[0][number]
const board="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const id=(n:number)=>String(n).padStart(32,"0")
const a=id(1),b=id(2),edge=id(3),outer=id(4),folder=id(5),third=id(6),second=id(7),image=id(8)
const asset="11111111-1111-4111-8111-111111111111"
const node=(key:string,parentId:string|null,type:string):Entry=>({kind:"node",payload:{id:key,graphUid:board,type:"note",version:7,parentId,style:{type,groupIds:[]},label:{markdown:key},content:{markdown:"Original"}}})
const link=(key:string,source:string,target:string):Entry=>({kind:"link",payload:{id:key,graphUid:board,type:"link",version:7,parentId:folder,source,target,style:{groupIds:[]},properties:{startPoint:{type:"position",position:{x:1,y:2},isLocalOffset:true},endPoint:{type:"position",position:{x:3,y:4},isLocalOffset:true}}}})
const rootImage:Entry={kind:"node",payload:{id:image,graphUid:board,type:"note",version:7,style:{type:"image",groupIds:[]},properties:{imageUrl:{type:"image",image:{url:"/patchboard-private/api/assets?board_id="+board+"&asset_id="+asset}}}}}
const initial=[node(outer,null,"folder"),node(folder,outer,"folder"),node(a,folder,"sheet"),node(b,folder,"sheet"),node(third,folder,"sheet"),link(edge,a,b),link(second,b,third),rootImage]
const previous=initial.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
const images=[{entityId:image,assetId:asset}]
const edit=(rows:readonly Entry[],key:string,patch:Record<string,unknown>)=>rows.map(row=>row.payload.id===key?{...row,payload:{...row.payload,...patch}}:row)
const check=(desired:readonly Entry[])=>linkedAdoptionWithFrozenImagesTailIds(initial,previous,desired,board,images)
it("composes only the existing linked graph with an immutable root image",()=>{
  expect(check(initial)).toEqual([])
  expect(new Set(check(edit(edit(initial,a,{content:{markdown:"A"}}),b,{content:{markdown:"B"}})))).toEqual(new Set([a,b]))
  for(const bad of [
    edit(initial,image,{parentId:folder}),edit(initial,image,{label:{markdown:"new"}}),
    edit(initial,edge,{target:image}),edit(initial,second,{source:a,target:b}),
    initial.filter(row=>row.payload.id!==image),
    [...initial,node(id(9),folder,"sheet")],
  ])expect(()=>check(bad)).toThrow()
  expect(()=>linkedAdoptionWithFrozenImagesTailIds(initial,previous,initial,board,[...images,...images])).toThrow()
})
