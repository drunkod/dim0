import { describe, expect, it } from "vitest"
import { folderNestedAdoptionTailIds } from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"
import { assertAdoptionSnapshotSize, validateProtectedAdoptionTail, type JazzAdoptionCommand } from "./jazz-board-adoption"

const fixture=(count:number)=>{
  const entities:JazzAdoptionCommand["entities"]=[
    ...["folder","folder-b","empty"].map(id=>({kind:"node" as const,payload:{id,type:"note",version:1,parentId:null,style:{type:"folder"},label:{markdown:id}}})),
    ...Array.from({length:count},(_,i)=>({kind:"node" as const,payload:{id:"child-"+i,type:"note",version:1,parentId:i%2?"folder-b":"folder",style:{type:"rectangle"},label:{markdown:"Child "+i},content:{markdown:"before "+i}}})),
  ]
  const previous=entities.map(row=>({...row,version:1}))
  const initial:JazzAdoptionCommand={boardId:"board",actorId:"actor",title:"Multi-folder board",requestId:"initial",capturedSeq:1,entities}
  const desired=entities.map((row,i)=>i===3||i===4?{...row,payload:{...row.payload,content:{markdown:"edited "+i}}}:row)
  return {entities,previous,initial,desired}
}
describe("Wave84 fixed-parent notes across immutable root folders",()=>{
  for(const count of [2,5,497])it("admits "+count+" children with original IDs",()=>{
    const {entities,previous,initial,desired}=fixture(count)
    const ids=entities.slice(3).map(row=>String(row.payload.id)).sort()
    expect(folderNestedAdoptionTailIds(entities,previous,entities,true)).toEqual(ids)
    expect(folderNestedAdoptionTailIds(entities,previous,desired)).toEqual(ids)
    expect(()=>validateProtectedAdoptionTail(initial,previous,desired)).not.toThrow()
    expect(()=>assertAdoptionSnapshotSize(desired)).not.toThrow()
    expect(()=>folderNestedAdoptionTailIds(entities,previous,entities)).toThrow()
  })
  it("rejects entity overflow, duplicate, identity, parent, folder and non-body changes",()=>{
    const overflow=fixture(498)
    expect(()=>folderNestedAdoptionTailIds(overflow.entities,overflow.previous,overflow.desired)).toThrow()
    expect(()=>assertAdoptionSnapshotSize(overflow.desired)).toThrow()
    const {entities,previous,desired}=fixture(4)
    const change=(id:string,patch:Record<string,unknown>)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
    for(const bad of [
      [...desired.slice(0,-1),desired[1]],desired.slice(0,-1),
      change("child-3",{parentId:null}),change("child-3",{id:"other"}),
      change("folder",{label:{markdown:"changed folder"}}),
      change("child-3",{label:{markdown:"changed title",color:"#123456"}}),
      change("child-3",{content:{markdown:"blob:asset"}}),
      change("child-3",{content:{markdown:"x".repeat(16001)}}),
      change("child-3",{sheetParentId:"other"}),change("child-3",{style:{type:"rectangle",groupIds:["g"]}}),
    ])expect(()=>folderNestedAdoptionTailIds(entities,previous,bad)).toThrow()
    for(const bad of [
      change("child-3",{parentId:"folder"}),change("child-0",{parentId:"empty"}),
      change("folder-b",{label:{markdown:"edited"}}),change("empty",{parentId:"folder"}),
      change("child-0",{style:{type:"rectangle",groupIds:"malformed"}}),
    ])expect(()=>folderNestedAdoptionTailIds(entities,previous,bad)).toThrow()
    const duplicate=[...previous.slice(0,-1),previous[1]]
    expect(()=>folderNestedAdoptionTailIds(entities,duplicate,desired)).toThrow()
    expect(()=>folderNestedAdoptionTailIds(entities,previous.map(row=>row.payload.id==="folder"?{...row,version:2,payload:{...row.payload,version:2}}:row),desired)).toThrow()
  })
  it("accepts a fixed note with an empty sibling and retains the exact parent-only move",()=>{
    const {entities}=fixture(2)
    const initial=entities.filter(row=>["folder","folder-b","child-0"].includes(String(row.payload.id)))
    const previous=initial.map(row=>({...row,version:1}))
    const changed=initial.map(row=>row.payload.id==="child-0"?{...row,payload:{...row.payload,content:{markdown:"after"}}}:row)
    expect(folderNestedAdoptionTailIds(initial,previous,changed)).toEqual(["child-0"])
    const moved=initial.map(row=>row.payload.id==="child-0"?{...row,payload:{...row.payload,parentId:"folder-b"}}:row)
    expect(folderNestedAdoptionTailIds(initial,previous,moved)).toEqual(["child-0"])
    const movedPrevious=moved.map(row=>row.payload.id==="child-0"?{...row,version:2,payload:{...row.payload,version:2}}:{...row,version:1})
    expect(folderNestedAdoptionTailIds(initial,movedPrevious,moved,true)).toEqual(["child-0"])
    const movedAndEdited=changed.map(row=>row.payload.id==="child-0"?{...row,payload:{...row.payload,parentId:"folder-b"}}:row)
    expect(folderNestedAdoptionTailIds(initial,previous,movedAndEdited)).toEqual(["child-0"])
    expect(()=>folderNestedAdoptionTailIds(initial,previous,movedAndEdited.map(row=>row.payload.id==="child-0"?{...row,payload:{...row.payload,label:{markdown:"Unrelated title",color:"#123456"}}}:row))).toThrow()
    const folders=initial.slice(0,2)
    expect(folderNestedAdoptionTailIds(folders,folders.map(row=>({...row,version:1})),folders)).toEqual([])
  })
  it("preserves the exact existing 2 MiB wire snapshot boundary",()=>{
    const {entities}=fixture(497)
    const bytes=()=>new TextEncoder().encode(JSON.stringify(entities)).byteLength
    let remaining=2*1024*1024-bytes()
    for(const row of entities.slice(3)){
      const content=row.payload.content as {markdown:string}
      const count=Math.min(16000-content.markdown.length,remaining)
      content.markdown+="x".repeat(count);remaining-=count
      if(!remaining)break
    }
    expect(remaining).toBe(0)
    expect(bytes()).toBe(2*1024*1024)
    expect(()=>assertAdoptionSnapshotSize(entities)).not.toThrow()
    const previous=entities.map(row=>({...row,version:1}))
    expect(folderNestedAdoptionTailIds(entities,previous,entities,true)).toHaveLength(497)
    const last=entities.at(-1)!.payload.content as {markdown:string}
    last.markdown+="x"
    expect(bytes()).toBe(2*1024*1024+1)
    expect(()=>assertAdoptionSnapshotSize(entities)).toThrow()
  })
})
