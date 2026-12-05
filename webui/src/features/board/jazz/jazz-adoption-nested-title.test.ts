import {describe,expect,it} from "vitest"
import {folderNestedAdoptionTailIds} from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"
import {validateProtectedAdoptionTail,type JazzAdoptionCommand} from "./jazz-board-adoption"

type Rows=JazzAdoptionCommand["entities"]
const row=(id:string,parentId:string|null,type:string)=>({kind:"node" as const,payload:{id,type:"note",version:1,parentId,style:{type},label:{markdown:id,color:"#abcdef"},content:{markdown:"before",language:"plain"},properties:{nodePosition:{type:"position",position:{x:1,y:2}}}}})
const fixture=(nested=true):Rows=>nested?[row("outer",null,"folder"),row("inner","outer","folder"),row("child","inner","rectangle")]:[row("outer",null,"folder"),row("child","outer","rectangle")]
const previous=(rows:Rows)=>rows.map(r=>({...r,version:1}))
const change=(rows:Rows,id:string,patch:Record<string,unknown>)=>rows.map(r=>r.payload.id===id?{...r,payload:{...r.payload,...patch}}:r)
const title={markdown:"renamed",color:"#abcdef"},body={markdown:"new body",language:"plain"}
describe("Wave86 title/body promotion tails",()=>{
  for(const nested of [true,false])it("accepts title-only and atomic pair with original metadata, nested="+nested,()=>{
    const rows=fixture(nested),prev=previous(rows)
    for(const patch of [{label:title},{label:title,content:body},{content:body}]){
      const desired=change(rows,"child",patch)
      expect(folderNestedAdoptionTailIds(rows,prev,desired)).toEqual(["child"])
      const initial:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Nested",requestId:"initial",capturedSeq:1,entities:rows}
      expect(()=>validateProtectedAdoptionTail(initial,prev,desired)).not.toThrow()
      const later=desired.map(r=>r.payload.id==="child"?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
      expect(folderNestedAdoptionTailIds(rows,later,change(desired,"child",{label:{...title,markdown:"second"}}))).toEqual(["child"])
    }
  })
  it("allows plain missing label creation/clear but not styled metadata removal",()=>{
    const rows=fixture().map(r=>{const payload={...r.payload};if(payload.id==="child")delete payload.label;return {...r,payload}})
    const desired=change(rows,"child",{label:{markdown:"new title"}})
    expect(folderNestedAdoptionTailIds(rows,previous(rows),desired)).toEqual(["child"])
    const later=desired.map(r=>r.payload.id==="child"?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    expect(folderNestedAdoptionTailIds(rows,later,rows)).toEqual(["child"])
    expect(()=>folderNestedAdoptionTailIds(fixture(),previous(fixture()),change(fixture(),"child",{label:undefined}))).toThrow()
  })
  it("rejects label/content style, malformed labels, title overflow/assets, geometry/folder/reparent and mixed nested move; accepts root move with title",()=>{
    const rows=fixture()
    for(const patch of [
      {label:{markdown:"new title",color:"#123456"}},{label:{markdown:"new title"}},{label:{markdown:"x".repeat(2001),color:"#abcdef"}},
      {label:{markdown:"blob:asset",color:"#abcdef"}},{label:{markdown:3,color:"#abcdef"}},{label:"new title"},{label:null},
      {label:title,content:{markdown:"body",language:"other"}},{label:title,properties:{nodePosition:{type:"position",position:{x:2,y:2}}}},
      {label:title,parentId:"outer"},{label:title,sheetParentId:"outer"},
    ])expect(()=>folderNestedAdoptionTailIds(rows,previous(rows),change(rows,"child",patch))).toThrow()
    expect(()=>folderNestedAdoptionTailIds(rows,previous(rows),change(rows,"inner",{label:title}))).toThrow()
    const roots=change(rows,"inner",{parentId:null})
    expect(folderNestedAdoptionTailIds(roots,previous(roots),change(roots,"child",{parentId:"outer",label:title}))).toEqual(["child"])
    expect(()=>folderNestedAdoptionTailIds(roots,previous(roots),change(roots,"child",{parentId:"outer",label:{...title,color:"#123456"}}))).toThrow()
    expect(folderNestedAdoptionTailIds(roots,previous(roots),change(roots,"child",{parentId:"outer"}))).toEqual(["child"])
  })
  it("retains the 2000 character title boundary",()=>{
    const rows=fixture()
    expect(folderNestedAdoptionTailIds(rows,previous(rows),change(rows,"child",{label:{...title,markdown:"x".repeat(2000)}}))).toEqual(["child"])
  })
})
