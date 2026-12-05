import {describe,expect,it} from "vitest"
import {folderNestedAdoptionTailIds} from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"
import {validateProtectedAdoptionTail,assertAdoptionSnapshotSize,type JazzAdoptionCommand} from "./jazz-board-adoption"

type Rows=JazzAdoptionCommand["entities"]
const row=(id:string,parentId:string|null,type:string)=>({kind:"node" as const,payload:{id,type:"note",version:1,parentId,style:{type},label:{markdown:id,color:"#abcdef"},content:{markdown:"body "+id},properties:{nodePosition:{type:"position",position:{x:1,y:2}}}}})
const fixture=(count=2):Rows=>[row("A",null,"folder"),row("B",null,"folder"),row("move","A","rectangle"),...Array.from({length:count},(_,i)=>row("sibling-"+i,i%2?"B":"A","rectangle"))]
const previous=(rows:Rows)=>rows.map(r=>({...r,version:1}))
const change=(rows:Rows,id:string,patch:Record<string,unknown>):Rows=>rows.map(r=>r.payload.id===id?{...r,payload:{...r.payload,...patch}}:r)
const move=(rows:Rows)=>change(rows,"move",{parentId:"B"})
const validate=(rows:Rows,prior=previous(rows),next=move(rows),unchanged=false)=>folderNestedAdoptionTailIds(rows,prior,next,unchanged)
describe("Wave87 two root folders with immutable siblings",()=>{
  for(const count of [1,2,497])it("admits one move with "+count+" siblings, independent of input order",()=>{
    const rows=fixture(count),next=move(rows),base=previous(rows)
    expect(validate(rows)).toEqual(["move"])
    expect(folderNestedAdoptionTailIds([...rows].reverse(),[...base].reverse(),next)).toEqual(["move"])
    const initial:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Two folders",requestId:"initial",capturedSeq:1,entities:rows}
    expect(()=>validateProtectedAdoptionTail(initial,base,next)).not.toThrow()
    expect(()=>assertAdoptionSnapshotSize(next)).not.toThrow()
    expect(rows.filter(r=>r.payload.id!=="move")).toEqual(next.filter(r=>r.payload.id!=="move"))
  })
  it("rejects simultaneous title/body/geometry changes, missing destination, added/nested folder, malformed/asset/link children",()=>{
    const rows=fixture(),next=move(rows)
    for(const bad of [
      change(next,"move",{label:{markdown:"renamed",color:"#123456"}}),change(next,"sibling-0",{label:{markdown:"renamed",color:"#abcdef"}}),
      change(next,"sibling-1",{content:{markdown:"edited"}}),change(next,"move",{properties:{}}),
      change(next,"move",{parentId:"unknown"}),change(next,"move",{parentId:null}),change(next,"B",{parentId:"A"}),
      change(next,"A",{label:{markdown:"edited folder"}}),change(next,"sibling-0",{style:{type:"rectangle",groupIds:"bad"}}),
      change(next,"sibling-0",{style:{type:"rectangle",groupIds:["g"]}}),change(next,"sibling-0",{sheetParentId:"A"}),
      change(next,"sibling-0",{content:{markdown:"blob:asset"}}),next.slice(1),[...next.slice(0,-1),next[0]],
    ])expect(()=>validate(rows,previous(rows),bad)).toThrow()
    for(const bad of [change(rows,"B",{parentId:"A"}),[...rows,{kind:"link" as const,payload:{id:"link",parentId:"A"}}]])expect(()=>validate(bad)).toThrow()
    expect(()=>validate(rows,previous(rows),[...next,row("C",null,"folder")])).toThrow()
    expect(()=>validate(fixture(498))).toThrow()
  })
  it("admits acknowledged same-child move back, rejects a different child and unchanged server request",()=>{
    const rows=fixture(),next=move(rows),base=next.map(r=>r.payload.id==="move"?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    expect(validate(rows,base,next,true)).toEqual(["move"])
    expect(()=>validate(rows,base,next)).toThrow()
    expect(validate(rows,base,rows)).toEqual(["move"])
    expect(()=>validate(rows,base,change(next,"sibling-0",{parentId:"B"}))).toThrow()
    expect(()=>validate(rows,base,change(rows,"sibling-0",{parentId:"B"}))).toThrow()
    expect(()=>validate(rows,previous(change(rows,"sibling-0",{label:{markdown:"changed"}})),next)).toThrow()
  })
})

describe("Wave89 multi-root parent-only moves",()=>{
  for(const count of [3,10])it("moves to an explicit third or last root; every other record immutable, roots="+count,()=>{
    const rows=[...fixture(),...Array.from({length:count-2},(_,i)=>row("extra-"+i,null,"folder"))]
    const destination="extra-"+(count-3),next=change(rows,"move",{parentId:destination})
    expect(validate(rows,previous(rows),next)).toEqual(["move"])
    expect(validate(rows)).toEqual(["move"])
    expect(folderNestedAdoptionTailIds([...rows].reverse(),previous(rows),[...next].reverse())).toEqual(["move"])
    const prior=next.map(r=>r.payload.id==="move"?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    expect(validate(rows,prior,move(rows))).toEqual(["move"])
    expect(validate(rows,prior,rows)).toEqual(["move"])
    expect(validate(rows,prior,next,true)).toEqual(["move"])
    expect(()=>validate(rows,prior,change(next,"sibling-0",{parentId:destination}))).toThrow()
    expect(()=>validate(rows,previous(rows),change(next,"sibling-0",{label:{markdown:"unrelated edit"}}))).toThrow()
    expect(()=>validate(rows,previous(rows),next.filter(r=>r.payload.id!==destination))).toThrow()
    expect(()=>validate(rows,previous(rows),rows)).toThrow()
    expect(()=>validate(rows,previous(rows),change(next,destination,{parentId:"B"}))).toThrow()
    expect(()=>validate(rows,previous(rows),change(next,"move",{parentId:"unknown"}))).toThrow()
  })
  it("does not bypass root folder quota or admit nested forest moves",()=>{
    const over=[...fixture(),...Array.from({length:9},(_,i)=>row("extra-"+i,null,"folder"))]
    expect(()=>validate(over)).toThrow()
    const nested=[...fixture(),row("C","B","folder")]
    expect(()=>validate(nested)).toThrow()
  })
})

describe("Wave92 two simultaneous ordinary child moves",()=>{
  it("admits two moves, preserves every other payload and returns stable IDs",()=>{
    const rows=[...fixture(),row("C",null,"folder")]
    const base=previous(rows),next=change(change(rows,"move",{parentId:"C"}),"sibling-1",{parentId:"A"})
    expect(validate(rows,base,next)).toEqual(["move","sibling-1"])
    expect(folderNestedAdoptionTailIds([...rows].reverse(),[...base].reverse(),[...next].reverse())).toEqual(["move","sibling-1"])
    const initial:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Three folders",requestId:"initial",capturedSeq:1,entities:rows}
    expect(()=>validateProtectedAdoptionTail(initial,base,next)).not.toThrow()
    expect(rows.filter(r=>!["move","sibling-1"].includes(String(r.payload.id)))).toEqual(next.filter(r=>!["move","sibling-1"].includes(String(r.payload.id))))
    for(const bad of [
      change(next,"sibling-1",{parentId:"unknown"}),
      change(next,"sibling-0",{content:{markdown:"unrelated body"}}),change(next,"move",{properties:{}}),
      change(next,"C",{label:{markdown:"renamed folder"}}),[...next,row("extra","A","rectangle")],
    ])expect(()=>validate(rows,base,bad)).toThrow()
    const prior=next.map(r=>["move","sibling-1"].includes(String(r.payload.id))?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    expect(validate(rows,prior,next,true)).toEqual(["move","sibling-1"])
    expect(validate(rows,prior,rows)).toEqual(["move","sibling-1"])
    expect(()=>validate(rows,prior,change(next,"sibling-0",{parentId:"B"}))).toThrow()
  })
})

describe("Wave97 multi-child initial parent-only batch",()=>{
  for(const count of [3,20,498])it("admits "+count+" ordinary children within the snapshot limit",()=>{
    const rows=[row("A",null,"folder"),row("B",null,"folder"),...Array.from({length:count},(_,i)=>row("move-"+String(i).padStart(3,"0"),"A","rectangle"))]
    const desired=rows.map(r=>r.payload.parentId==="A"?{...r,payload:{...r.payload,parentId:"B"}}:r)
    const ids=rows.slice(2).map(r=>r.payload.id).sort()
    expect(folderNestedAdoptionTailIds(rows,previous(rows),desired)).toEqual(ids)
    expect(folderNestedAdoptionTailIds([...rows].reverse(),previous(rows),[...desired].reverse())).toEqual(ids)
    expect(()=>assertAdoptionSnapshotSize(desired)).not.toThrow()
  })
  it("fences acknowledged participants even after moving back to original parents",()=>{
    const rows=[...fixture(),row("C",null,"folder"),row("unmoved","C","sheet")]
    const ids=["move","sibling-0","sibling-1"]
    const first=change(change(change(rows,"move",{parentId:"C"}),"sibling-0",{parentId:"B"}),"sibling-1",{parentId:"A"})
    expect(validate(rows,previous(rows),first)).toEqual(ids)
    const ack=first.map(r=>ids.includes(String(r.payload.id))?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    expect(validate(rows,ack,rows)).toEqual(ids)
    expect(()=>validate(rows,ack,change(first,"unmoved",{parentId:"B"}))).toThrow()
    const returned=rows.map(r=>ids.includes(String(r.payload.id))?{...r,version:3,payload:{...r.payload,version:3}}:{...r,version:1})
    expect(validate(rows,returned,first)).toEqual(ids)
    expect(()=>validate(rows,returned,change(rows,"unmoved",{parentId:"B"}))).toThrow()
    expect(()=>validate(rows,returned,change(first,"unmoved",{parentId:"B"}))).toThrow()
  })
})

describe("Wave98 one moved-child body edit in initial batch",()=>{
  it("admits three moves with one body edit, rejects unrelated or subsequent body changes",()=>{
    const rows=[...fixture(),row("C",null,"folder"),row("unmoved","C","sheet")]
    const base=previous(rows),moved=change(change(change(rows,"move",{parentId:"C"}),"sibling-0",{parentId:"B"}),"sibling-1",{parentId:"A"})
    const edited=change(moved,"move",{content:{markdown:"Saved moved body"}}),ids=["move","sibling-0","sibling-1"]
    expect(validate(rows,base,edited)).toEqual(ids)
    for(const bad of [
      change(edited,"unmoved",{content:{markdown:"Unrelated body"}}),
      change(edited,"move",{content:{markdown:"Saved moved body",other:"metadata"}}),
      change(edited,"move",{label:{markdown:"Changed title",color:"#123456"}}),
      change(edited,"move",{content:{markdown:"blob:asset"}}),
      change(edited,"move",{content:{markdown:"x".repeat(16001)}}),
    ])expect(()=>validate(rows,base,bad)).toThrow()
    const prior=edited.map(r=>ids.includes(String(r.payload.id))?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    const returned=change(rows,"move",{content:{markdown:"Saved moved body"}})
    expect(validate(rows,prior,returned)).toEqual(ids)
    expect(()=>validate(rows,prior,rows)).toThrow()
    expect(()=>validate(rows,prior,change(returned,"move",{content:{markdown:"Another body"}}))).toThrow()
    expect(()=>validate(rows,prior,change(edited,"unmoved",{parentId:"B"}))).toThrow()
  })
})

describe("Wave102 initial moved-child body batch",()=>{
  for(const count of [2,3,20,498])it("admits "+count+" moved body edits within the existing snapshot bounds",()=>{
    const rows=[row("A",null,"folder"),row("B",null,"folder"),...Array.from({length:count},(_,i)=>row("moved-"+i,"A","rectangle"))]
    const base=previous(rows),ids=rows.slice(2).map(r=>String(r.payload.id)).sort()
    const edited=rows.map((r,i)=>i<2?r:{...r,payload:{...r.payload,parentId:"B",content:{markdown:"new body "+i}}})
    expect(validate(rows,base,edited)).toEqual(ids)
    expect(validate(rows,[...base].reverse(),[...edited].reverse())).toEqual(ids)
    const initial:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Moved body batch",requestId:"initial",capturedSeq:1,entities:rows}
    expect(()=>validateProtectedAdoptionTail(initial,base,edited)).not.toThrow()
    expect(()=>assertAdoptionSnapshotSize(edited)).not.toThrow()
    const prior=edited.map((r,i)=>i<2?{...r,version:1}:{...r,version:2,payload:{...r.payload,version:2}})
    const returned=edited.map((r,i)=>i<2?r:{...r,payload:{...r.payload,parentId:"A"}})
    expect(validate(rows,prior,edited,true)).toEqual(ids)
    expect(validate(rows,prior,returned)).toEqual(ids)
    expect(()=>validate(rows,prior,rows)).toThrow()
    expect(()=>validate(rows,prior,change(returned,"moved-0",{content:{markdown:"new subsequent body"}}))).toThrow()
  })
  it("every edited child must move; no metadata, new participant, asset or oversized body",()=>{
    const rows=[...fixture(),row("C",null,"folder"),row("unmoved","C","sheet")]
    const base=previous(rows)
    const desired=change(change(rows,"move",{parentId:"C",content:{markdown:"first edit"}}),"sibling-1",{parentId:"A",content:{markdown:"second edit"}})
    expect(validate(rows,base,desired)).toEqual(["move","sibling-1"])
    for(const bad of [
      change(desired,"unmoved",{content:{markdown:"unrelated"}}),
      change(desired,"sibling-1",{parentId:"B"}),
      change(desired,"sibling-1",{content:{markdown:"second edit",other:"metadata"}}),
      change(desired,"sibling-1",{content:{markdown:"blob:asset"}}),
      change(desired,"sibling-1",{content:{markdown:"x".repeat(16001)}}),
      change(desired,"sibling-1",{label:{markdown:"new title",color:"#123456"}}),
      change(desired,"B",{properties:{}})
    ])expect(()=>validate(rows,base,bad)).toThrow()
    const prior=desired.map(r=>["move","sibling-1"].includes(String(r.payload.id))?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    expect(()=>validate(rows,prior,change(desired,"unmoved",{parentId:"B"}))).toThrow()
    expect(()=>validate(rows,prior,change(desired,"move",{parentId:"A",content:{markdown:"third edit"}}))).toThrow()
  })
})

describe("Wave104 initial moved-child title and body",()=>{
  it("admits title-only and title/body on two moved children with preserved label metadata",()=>{
    const rows=[...fixture(),row("C",null,"folder"),row("unmoved","C","sheet")]
    const base=previous(rows),ids=["move","sibling-1"]
    const edited=change(change(rows,"move",{parentId:"C",label:{markdown:"New caption",color:"#abcdef"},content:{markdown:"New body"}}),
      "sibling-1",{parentId:"A",label:{markdown:"Second caption",color:"#abcdef"}})
    expect(validate(rows,base,edited)).toEqual(ids)
    expect(validate(rows,[...base].reverse(),[...edited].reverse())).toEqual(ids)
    const initial:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Caption move",requestId:"initial",capturedSeq:1,entities:rows}
    expect(()=>validateProtectedAdoptionTail(initial,base,edited)).not.toThrow()
    for(const bad of [
      change(edited,"unmoved",{label:{markdown:"Unrelated",color:"#abcdef"}}),
      change(edited,"move",{label:{markdown:"New caption"}}),
      change(edited,"move",{label:{markdown:"New caption",color:"#123456"}}),
      change(edited,"move",{label:{markdown:"x".repeat(2001),color:"#abcdef"}}),
      change(edited,"move",{label:{markdown:3,color:"#abcdef"}}),
      change(edited,"move",{label:null}),change(edited,"move",{label:"invalid"}),
      change(edited,"move",{label:{markdown:"asset:bad",color:"#abcdef"}}),
      change(edited,"move",{parentId:"A"}),change(edited,"A",{label:{markdown:"folder edit",color:"#abcdef"}})
    ])expect(()=>validate(rows,base,bad)).toThrow()
    const prior=edited.map(r=>ids.includes(String(r.payload.id))?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    const returned=change(change(edited,"move",{parentId:"A"}),"sibling-1",{parentId:"B"})
    expect(validate(rows,prior,returned)).toEqual(ids)
    expect(()=>validate(rows,prior,change(returned,"move",{label:{markdown:"Subsequent rename",color:"#abcdef"}}))).toThrow()
    expect(()=>validate(rows,prior,rows)).toThrow()
    expect(()=>validate(rows,prior,change(edited,"unmoved",{parentId:"B"}))).toThrow()
    expect(()=>validate(rows,previous(change(rows,"move",{label:{markdown:"Unacknowledged rename",color:"#abcdef"}})),edited)).toThrow()
  })
  it("supports plain missing/empty captions but never removes existing styling",()=>{
    const rows=change(fixture(),"move",{label:undefined})
    const next=change(move(rows),"move",{label:{markdown:"First caption"}})
    expect(validate(rows,previous(rows),next)).toEqual(["move"])
    const plain=change(fixture(),"move",{label:{markdown:"Old"}})
    expect(validate(plain,previous(plain),change(move(plain),"move",{label:undefined}))).toEqual(["move"])
    const styled=fixture()
    expect(validate(styled,previous(styled),change(move(styled),"move",{label:{markdown:"",color:"#abcdef"}}))).toEqual(["move"])
    expect(()=>validate(styled,previous(styled),change(move(styled),"move",{label:undefined}))).toThrow()
  })
})
