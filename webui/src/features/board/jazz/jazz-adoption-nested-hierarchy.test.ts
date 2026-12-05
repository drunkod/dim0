import { describe,expect,it } from "vitest"
import { folderNestedAdoptionTailIds } from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"
import { assertAdoptionSnapshotSize,validateProtectedAdoptionTail,type JazzAdoptionCommand } from "./jazz-board-adoption"

type Rows=JazzAdoptionCommand["entities"]
const row=(id:string,parentId:string|null,type:string,body="before")=>({kind:"node" as const,payload:{id,type:"note",version:1,parentId,style:{type},label:{markdown:id},content:{markdown:body}}})
const previous=(rows:Rows)=>rows.map(r=>({...r,version:1}))
const change=(rows:Rows,id:string,patch:Record<string,unknown>):Rows=>rows.map(r=>r.payload.id===id?{...r,payload:{...r.payload,...patch}}:r)
const edit=(rows:Rows)=>change(rows,"child",{content:{markdown:"after"}})
const fixture=()=>[row("outer",null,"folder"),row("inner","outer","folder"),row("child","inner","rectangle")]
const validate=(rows:Rows,prior=previous(rows),next=edit(rows))=>folderNestedAdoptionTailIds(rows,prior,next)
describe("Wave85 immutable nested folder promotion",()=>{
  it("admits the exact three-record reproduction, including child-before-parent order",()=>{
    const rows=fixture(),desired=edit(rows)
    expect(validate(rows)).toEqual(["child"])
    expect(validate([...rows].reverse(),previous(rows),desired)).toEqual(["child"])
    const initial:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Nested",requestId:"initial",capturedSeq:1,entities:rows}
    expect(()=>validateProtectedAdoptionTail(initial,previous(rows),desired)).not.toThrow()
    expect(folderNestedAdoptionTailIds(rows,previous(rows),rows,true)).toEqual(["child"])
    expect(()=>validate(rows,previous(rows),rows)).toThrow()
    const base=desired.map(r=>r.payload.id==="child"?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    expect(validate(rows,base,change(desired,"child",{content:{markdown:"second"}}))).toEqual(["child"])
  })
  it("refuses missing parents, nonfolder parents, self/cycles, excess depth/layer quota in the initial graph",()=>{
    const rows=fixture()
    for(const bad of [
      change(rows,"inner",{parentId:"missing"}),change(rows,"inner",{parentId:"child"}),change(rows,"inner",{parentId:"inner"}),
      change(rows,"outer",{parentId:"inner"}),change(rows,"inner",{parentId:3}),
      [...change(rows,"child",{parentId:"third"}),row("third","inner","folder")],
      [...rows,...Array.from({length:10},(_,i)=>row("sibling-"+i,"outer","folder"))],
      [...rows,...Array.from({length:10},(_,i)=>row("root-"+i,null,"folder"))],
    ])expect(()=>validate(bad)).toThrow()
  })
  it("refuses altered parent or folder or note metadata in either baseline or desired",()=>{
    const rows=fixture(),desired=edit(rows)
    for(const bad of [
      change(desired,"inner",{parentId:null}),change(desired,"outer",{parentId:"inner"}),change(desired,"child",{parentId:"outer"}),
      change(desired,"inner",{label:{markdown:"other"}}),change(desired,"inner",{style:{type:"folder",groupIds:["g"]}}),
      change(desired,"child",{label:{markdown:"other",color:"#123456"}}),change(desired,"child",{sheetParentId:"outer"}),
      change(desired,"child",{content:{markdown:"blob:asset"}}),change(desired,"child",{content:{markdown:"x".repeat(16001)}}),
      [desired[0],desired[0],desired[2]],desired.slice(1),
    ])expect(()=>validate(rows,previous(rows),bad)).toThrow()
    for(const bad of [change(rows,"inner",{parentId:null}),change(rows,"child",{parentId:"outer"}),change(rows,"inner",{version:2})])
      expect(()=>validate(rows,previous(bad),desired)).toThrow()
  })
  it("allows unchanged empty nested folders and retains root-only parent move semantics",()=>{
    const folders=fixture().slice(0,2)
    expect(validate(folders,previous(folders),folders)).toEqual([])
    const roots=change(fixture(),"inner",{parentId:null})
    const moved=change(roots,"child",{parentId:"outer"})
    expect(validate(roots,previous(roots),moved)).toEqual(["child"])
    expect(validate(roots,previous(roots),edit(moved))).toEqual(["child"])
    expect(()=>validate(roots,previous(roots),change(edit(moved),"child",{label:{markdown:"Unrelated title",color:"#123456"}}))).toThrow()
  })
  it("retains 500 rows and exact 2 MiB client wire boundary with nested children",()=>{
    const rows:Rows=[...fixture(),...Array.from({length:497},(_,i)=>row("extra-"+i,"inner","rectangle"))]
    expect(validate(rows)).toHaveLength(498)
    expect(()=>assertAdoptionSnapshotSize(rows)).not.toThrow()
    const overflow=[...rows,row("overflow","inner","rectangle")]
    expect(()=>validate(overflow)).toThrow()
    expect(()=>assertAdoptionSnapshotSize(overflow)).toThrow()
    const bytes=()=>new TextEncoder().encode(JSON.stringify(rows)).byteLength
    let remaining=2*1024*1024-bytes()
    for(const r of rows.slice(2)){
      const content=r.payload.content as {markdown:string}
      const count=Math.min(16000-content.markdown.length,remaining)
      content.markdown+="x".repeat(count);remaining-=count;if(!remaining)break
    }
    expect(remaining).toBe(0);expect(bytes()).toBe(2*1024*1024)
    expect(()=>assertAdoptionSnapshotSize(rows)).not.toThrow()
    expect(folderNestedAdoptionTailIds(rows,previous(rows),rows,true)).toHaveLength(498)
    ;(rows.at(-1)!.payload.content as {markdown:string}).markdown+="x"
    expect(()=>assertAdoptionSnapshotSize(rows)).toThrow()
  })
})

describe("Wave106 one ordinary child between nested sibling folders",()=>{
  const rows=()=>[row("root",null,"folder"),row("from","root","folder"),row("to","root","folder"),
    row("child","from","rectangle"),row("untouched","to","sheet"),row("otherRoot",null,"folder"),row("otherInner","otherRoot","folder")]
  it("admits only the parent change with immutable folders and siblings; allows the same participant to return",()=>{
    const initial=rows(),base=previous(initial),desired=change(initial,"child",{parentId:"to"})
    expect(folderNestedAdoptionTailIds(initial,base,desired)).toEqual(["child"])
    expect(folderNestedAdoptionTailIds([...initial].reverse(),[...base].reverse(),desired)).toEqual(["child"])
    const command:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Nested",requestId:"initial",capturedSeq:1,entities:initial}
    expect(()=>validateProtectedAdoptionTail(command,base,desired)).not.toThrow()
    const ack=desired.map(r=>r.payload.id==="child"?{...r,version:2,payload:{...r.payload,version:2}}:{...r,version:1})
    expect(folderNestedAdoptionTailIds(initial,ack,desired,true)).toEqual(["child"])
    expect(folderNestedAdoptionTailIds(initial,ack,initial)).toEqual(["child"])
    expect(()=>folderNestedAdoptionTailIds(initial,ack,desired)).toThrow()
    expect(()=>folderNestedAdoptionTailIds(initial,ack,change(desired,"untouched",{parentId:"from"}))).toThrow()
    const returned=initial.map(r=>r.payload.id==="child"?{...r,version:3,payload:{...r.payload,version:3}}:{...r,version:1})
    expect(folderNestedAdoptionTailIds(initial,returned,desired)).toEqual(["child"])
    expect(()=>folderNestedAdoptionTailIds(initial,returned,change(initial,"untouched",{parentId:"from"}))).toThrow()
  })
  it("rejects cross-root, root target, missing destination, invalid ancestry, invalid participants or unrelated metadata edit",()=>{
    const initial=rows(),base=previous(initial),desired=change(initial,"child",{parentId:"to"})
    for(const bad of [
      change(desired,"child",{parentId:"otherInner"}),change(desired,"child",{parentId:"root"}),
      change(desired,"child",{parentId:"missing"}),change(desired,"child",{parentId:null}),
      change(desired,"to",{parentId:"from"}),change(desired,"root",{label:{markdown:"different"}}),
      change(desired,"child",{content:{markdown:"edited",language:"other"}}),change(desired,"child",{label:{markdown:"changed",color:"#123456"}}),
      change(desired,"child",{properties:{}}),change(desired,"child",{sheetParentId:"from"}),
      change(desired,"child",{style:{type:"rectangle",groupIds:["g"]}}),
      change(desired,"untouched",{parentId:"from",content:{markdown:"changed",language:"other"}}),change(desired,"untouched",{content:{markdown:"changed"}}),
      desired.filter(r=>r.payload.id!=="to"),[...desired.slice(0,-1),desired[0]]
    ])expect(()=>folderNestedAdoptionTailIds(initial,base,bad)).toThrow()
    for(const bad of [change(initial,"to",{parentId:"missing"}),change(initial,"to",{parentId:"from"}),change(initial,"root",{parentId:"to"})])
      expect(()=>folderNestedAdoptionTailIds(bad,previous(bad),desired)).toThrow()
    const forged=previous(change(initial,"child",{parentId:"to"}))
    expect(()=>folderNestedAdoptionTailIds(initial,forged,initial)).toThrow()
    expect(()=>folderNestedAdoptionTailIds(initial,base.map(r=>r.payload.id==="to"?{...r,version:2,payload:{...r.payload,version:2}}:r),desired)).toThrow()
  })
})

describe("Wave107 two nested structural participants",()=>{
  const initial=[row("root",null,"folder"),row("from","root","folder"),row("to","root","folder"),
    row("a","from","sheet"),row("b","to","rectangle"),row("c","from","sheet"),
    row("otherRoot",null,"folder"),row("otherFrom","otherRoot","folder"),row("otherTo","otherRoot","folder"),row("d","otherFrom","sheet")]
  const base=previous(initial)
  const desired=change(change(initial,"a",{parentId:"to"}),"b",{parentId:"from"})
  const ack=(rows:Rows,versions:Record<string,number>)=>rows.map(r=>({...r,version:versions[String(r.payload.id)]??1,payload:{...r.payload,version:versions[String(r.payload.id)]??1}}))
  it("two parent-only changes under one root, both return then existing participants only",()=>{
    expect(folderNestedAdoptionTailIds(initial,base,desired)).toEqual(["a","b"])
    expect(folderNestedAdoptionTailIds([...initial].reverse(),[...base].reverse(),desired)).toEqual(["a","b"])
    const moved=ack(desired,{a:2,b:2})
    const returnedA=change(desired,"a",{parentId:"from"})
    expect(folderNestedAdoptionTailIds(initial,moved,returnedA)).toEqual(["a","b"])
    expect(folderNestedAdoptionTailIds(initial,ack(returnedA,{a:3,b:2}),initial)).toEqual(["a","b"])
    const returned=ack(initial,{a:3,b:3})
    expect(folderNestedAdoptionTailIds(initial,returned,desired)).toEqual(["a","b"])
    expect(folderNestedAdoptionTailIds(initial,returned,change(initial,"a",{parentId:"to"}))).toEqual(["a","b"])
    for(const bad of [change(initial,"c",{parentId:"to"}),change(desired,"c",{parentId:"to"}),change(initial,"d",{parentId:"otherTo"})])
      expect(()=>folderNestedAdoptionTailIds(initial,returned,bad)).toThrow()
    const one=ack(change(initial,"a",{parentId:"to"}),{a:2})
    expect(()=>folderNestedAdoptionTailIds(initial,one,desired)).toThrow()
    expect(()=>folderNestedAdoptionTailIds(initial,ack(initial,{a:3}),change(initial,"b",{parentId:"from"}))).toThrow()
  })
  it("rejects third initial participant, separate-root participants and unrelated edits",()=>{
    for(const bad of [change(desired,"c",{parentId:"to"}),change(change(initial,"a",{parentId:"to"}),"d",{parentId:"otherTo"}),
      change(desired,"b",{label:{markdown:"changed",color:"#123456"}}),change(desired,"b",{content:{markdown:"changed",language:"other"}}),
      change(desired,"b",{parentId:"otherTo"}),change(desired,"c",{properties:{}}),change(desired,"to",{parentId:null})])
      expect(()=>folderNestedAdoptionTailIds(initial,base,bad)).toThrow()
  })
})

describe("Wave108 initial nested moved-child Markdown",()=>{
  const initial=[row("root",null,"folder"),row("from","root","folder"),row("to","root","folder"),
    {...row("a","from","sheet"),payload:{...row("a","from","sheet").payload,label:{markdown:"Caption",color:"#abcdef"},content:{markdown:"Body",language:"plain"}}},
    row("b","to","rectangle"),row("c","from","sheet")]
  const base=previous(initial)
  const moved=change(change(initial,"a",{parentId:"to"}),"b",{parentId:"from"})
  const label={markdown:"New caption",color:"#abcdef"},content={markdown:"New body",language:"plain"}
  const desired=change(moved,"a",{label,content})
  const ack=(rows:Rows,version:number)=>rows.map(r=>({...r,version:["a","b"].includes(String(r.payload.id))?version:1,
    payload:{...r.payload,version:["a","b"].includes(String(r.payload.id))?version:1}}))
  it("allows title-only, body-only and combined text on moved participants; preserves styles",()=>{
    for(const patch of [{label},{content},{label,content}])
      expect(folderNestedAdoptionTailIds(initial,base,change(moved,"a",patch))).toEqual(["a","b"])
    expect(folderNestedAdoptionTailIds(initial,base,change(desired,"b",{label:{markdown:"Second caption"}}))).toEqual(["a","b"])
    const command:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Nested",requestId:"initial",capturedSeq:1,entities:initial}
    expect(()=>validateProtectedAdoptionTail(command,base,desired)).not.toThrow()
    expect(folderNestedAdoptionTailIds(initial,base,change(change(initial,"a",{parentId:"to"}),"a",{label,content}))).toEqual(["a"])
  })
  it("rejects unmoved text, forged baseline, invalid styles, oversize text and assets",()=>{
    for(const bad of [
      change(desired,"c",{label:{markdown:"Unmoved caption"}}),change(desired,"c",{content:{markdown:"Unmoved body"}}),
      change(desired,"a",{label:{...label,color:"#123456"}}),change(desired,"a",{label:{markdown:"Unstyled"}}),
      change(desired,"a",{content:{...content,language:"other"}}),change(desired,"a",{label:{...label,markdown:"x".repeat(2001)}}),
      change(desired,"a",{content:{...content,markdown:"x".repeat(16001)}}),change(desired,"a",{label:{...label,markdown:"blob:asset"}}),
      change(desired,"a",{properties:{}}),change(desired,"c",{parentId:"to"}),change(desired,"to",{label:{markdown:"Folder edit"}})])
      expect(()=>folderNestedAdoptionTailIds(initial,base,bad)).toThrow()
    expect(()=>folderNestedAdoptionTailIds(initial,previous(change(initial,"a",{label})),desired)).toThrow()
    expect(()=>folderNestedAdoptionTailIds(initial,previous(change(initial,"a",{content})),desired)).toThrow()
  })
  it("acknowledged text travels with original participants; structural return cannot edit new text",()=>{
    const back=change(change(desired,"a",{parentId:"from"}),"b",{parentId:"to"})
    expect(folderNestedAdoptionTailIds(initial,ack(desired,2),back)).toEqual(["a","b"])
    expect(folderNestedAdoptionTailIds(initial,ack(back,3),desired)).toEqual(["a","b"])
    expect(()=>folderNestedAdoptionTailIds(initial,ack(desired,2),change(back,"a",{label:{...label,markdown:"Later caption"}}))).toThrow()
    expect(()=>folderNestedAdoptionTailIds(initial,ack(desired,2),change(back,"a",{content:{...content,markdown:"Later body"}}))).toThrow()
    expect(()=>folderNestedAdoptionTailIds(initial,ack(back,3),change(back,"c",{parentId:"to"}))).toThrow()
  })
})
