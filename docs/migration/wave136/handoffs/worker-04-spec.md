# Wave 136 exact implementation packet 04
Pinned base: eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Six targeted nested validator tests: exact graph and three selected orderings, old six-record shape/frozen count, alias/cycle/ambiguous roots, missing parents, split/dangling links, immutable ancestor/connector fields and version, pair lock for all three pairs, later edits/restore, third and late second rejection. Do not repeat exhaustive 5760 permutation cases already qualified in Wave135.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/eba95b3c/docs/migration/wave135/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-nested-linked-validator.test.ts", "sha256": "f3758434f71e206de16fd9de96b149e368dd7e0fb64eb63aa0842f2c930c6215", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-nested-linked-validator.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "99971ecf2adae1cc0ca1bb2051fe04ac26e355e00da4d5b6605b8f53fbd7c433", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-nested-linked-validator.test.ts
@@
 const secondLink="77777777777747778777777777777777"
 const secondConnector:Entry={...connector,payload:{...connector.payload,id:secondLink,source:middle,target:third,label:{markdown:"Second connector"}}}
 const oldShape:Entry[]=[folder,...[node(root),node(middle),connector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
-const first:Entry[]=[...oldShape,...[node(third),secondConnector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
+const outerId="88888888888848888888888888888888"
+const outer:Entry={...folder,payload:{...folder.payload,id:outerId,label:{markdown:"Outer folder"}}}
+const six:Entry[]=[...oldShape,...[node(third),secondConnector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
+const first:Entry[]=[...six.map(row=>row.payload.id===folderId?{...row,payload:{...row.payload,parentId:outerId}}:row),outer]
 const versions=(rows:readonly Entry[]):Previous[]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
 const change=<T extends Entry>(rows:readonly T[],id:string,patch:Record<string,unknown>):T[]=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
 const alias=(id:string)=>id.slice(0,8)+"-"+id.slice(8,12)+"-"+id.slice(12,16)+"-"+id.slice(16,20)+"-"+id.slice(20)
-const permutations=<T,>(rows:readonly T[]):T[][]=>rows.length===0?[[]]:rows.flatMap((row,i)=>permutations(rows.filter((_,j)=>i!==j)).map(tail=>[row,...tail]))
 const base=versions(first)
 const check=(next:readonly Entry[],previous:readonly Previous[]=base,initial:readonly Entry[]=first)=>linkedAdoptionTailIds(initial,previous,next,board)
-for(const reversed of [false,true])for(const id of [null,root,middle,third])it("accepts all 720 initial orders; reversed="+reversed+"; participant="+String(id),()=>{
-  const b=reversed?base.slice().reverse():base
-  const c=reversed?first.slice().reverse():first
-  const next=id===null?c:change(c,id,{content:{markdown:"Edited"}})
-  for(const a of permutations(first))expect(check(next,b,a)).toEqual(id===null?[]:[id])
+const edit=(rows:readonly Entry[],id:string,markdown:string)=>change(rows,id,{content:{markdown}})
+const pair=(a:string,b:string)=>edit(edit(first,a,"Edited A"),b,"Edited B")
+it("admits the exact nested folder tree independently of array order",()=>{
+  for(const rows of [first,[...first].reverse(),[outer,...first.filter(row=>row.payload.id!==outerId)]]){
+    expect(check(rows,versions(rows),rows)).toEqual([])
+    expect(new Set(check(pair(root,middle),versions(rows),rows))).toEqual(new Set([root,middle]))
+  }
+  expect(check(six,versions(six),six)).toEqual([])
+  expect(()=>check(first,versions(six),six)).toThrow(/reconciliation slice/)
+  expect(()=>check(six,base,first)).toThrow(/reconciliation slice/)
 })
-for(const id of [root,middle,third])it("keeps the acknowledged participant fixed even after clear and restore "+id,()=>{
-  const sibling=id===root?middle:root
-  const advance=(v:number,content:unknown)=>change(base,id,{version:v,content}).map(row=>row.payload.id===id?{...row,version:v}:row)
-  const committed=advance(2,{markdown:"New"})
-  const restored=advance(3,{markdown:"Original body"})
-  expect(check(committed,committed)).toEqual([])
-  expect(check(change(committed,id,{content:undefined}),committed)).toEqual([id])
-  expect(check(restored,restored)).toEqual([])
-  expect(()=>check(change(restored,sibling,{content:{markdown:"Switch"}}),restored)).toThrow(/reconciliation slice/)
+it("rejects ambiguous roots, aliases, cycles, missing parents and split graph admission",()=>{
+  for(const rows of [
+    change(first,folderId,{parentId:null}),change(first,folderId,{parentId:outerId.toUpperCase()+"x"}),
+    change(first,folderId,{parentId:alias(outerId)}),change(first,folderId,{parentId:other}),
+    change(first,outerId,{parentId:folderId}),change(first,outerId,{parentId:outerId}),
+    change(first,outerId,{id:alias(folderId)}),change(first,root,{parentId:outerId}),
+    change(first,third,{parentId:null}),change(first,leaf,{parentId:outerId}),
+    change(first,secondLink,{parentId:outerId}),change(first,secondLink,{target:outerId}),
+    change(first,secondLink,{source:root,target:middle}),change(first,secondLink,{target:alias(third)}),
+    change(first,secondLink,{properties:{startPoint:anchor(0,0),endPoint:{...anchor(1,1),isLocalOffset:false}}}),
+    [...first,node(other)],first.filter(row=>row.payload.id!==outerId),
+  ])expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
 })
-it("rejects malformed initial links and aliases, absent or floating anchors, extra nodes and mixed nested captures",()=>{
-  for(const patch of [
-    {source:other},{target:other},{source:alias(root)},{source:""},{target:root},{source:leaf},
-    {id:alias(root)},{parentId:null},{parentId:other},{parentId:alias(folderId)},{parentId:root},{graphUid:other},{deletedAt:"now"},
-    {properties:{startPoint:anchor(0,0),endPoint:{...anchor(1,1),isLocalOffset:false}}},
-    {properties:{startPoint:anchor(Infinity,0),endPoint:anchor(1,1)}},
-    {properties:{}},{style:{groupIds:[other]}},{label:{markdown:"asset:invalid"}},
-  ]){
-    const rows=change(first,leaf,patch)
-    expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
+it("locks both folders and both connector payloads in all snapshots",()=>{
+  for(const [id,patch] of [[outerId,{label:{markdown:"Renamed outer"}}],[folderId,{label:{markdown:"Renamed inner"}}],
+    [outerId,{content:{markdown:"Folder edit"}}],[folderId,{parentId:null}],[root,{parentId:outerId}],
+    [leaf,{properties:{startPoint:anchor(5,5),endPoint:anchor(1,1)}}],[secondLink,{style:{strokeColor:"#123456"}}]] as const){
+    expect(()=>check(change(first,id,patch))).toThrow(/reconciliation slice/)
+    expect(()=>check(first,change(base,id,patch))).toThrow(/reconciliation slice/)
   }
-  for(const rows of [[...first,node(other)],first.slice(0,3),change(first,middle,{sheetParentId:root}),change(first,middle,{parentId:root}),
-    change(first,middle,{parentId:null}),change(first,root,{parentId:alias(folderId)}),change(first,folderId,{parentId:root}),
-    change(first,folderId,{style:{type:"sheet"}}),change(first,folderId,{id:alias(root)}),change(first,folderId,{label:{markdown:"blob:asset"}})])
-    expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
+  for(const id of [outerId,folderId,leaf,secondLink]){
+    const advanced=change(base,id,{version:2}).map(row=>row.payload.id===id?{...row,version:2}:row)
+    expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
+  }
 })
-it("rejects any changed connector payload, endpoint reversal, version, note metadata and three edited notes",()=>{
-  for(const patch of [{source:middle,target:root},{label:{markdown:"Changed"}},{style:{strokeColor:"#123456"}},{properties:{startPoint:anchor(10,0),endPoint:anchor(0,40)}}]){
-    expect(()=>check(change(first,leaf,patch))).toThrow(/reconciliation slice/)
-    expect(()=>check(first,change(base,leaf,patch))).toThrow(/reconciliation slice/)
-  }
-  const advanced=change(base,leaf,{version:2}).map(row=>row.kind==="link"?{...row,version:2}:row)
-  expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
-  expect(()=>check(change(change(change(first,root,{content:{markdown:"A"}}),middle,{content:{markdown:"B"}}),third,{content:{markdown:"C"}}))).toThrow(/reconciliation slice/)
-  for(const patch of [{label:{markdown:"Changed title"}},{content:{markdown:":::page "+other}},{content:{markdown:"blob:asset"}},{content:{markdown:"x".repeat(16001)}}])
-    expect(()=>check(change(first,root,patch))).toThrow(/reconciliation slice/)
-  expect(()=>check(first,versions(first.slice(0,2)),first.slice(0,2))).toThrow(/reconciliation slice/)
-})
-
-it("folder is immutable in every field and cannot be the edited participant",()=>{
-  for(const patch of [{label:{markdown:"New folder name"}},{content:{markdown:"Folder body"}},{properties:{nodePosition:{position:{x:1,y:2}}}},{style:{type:"folder",strokeColor:"#123456"}},{createdAt:"changed"},{parentId:root}]){
-    expect(()=>check(change(first,folderId,patch))).toThrow(/reconciliation slice/)
-    expect(()=>check(first,change(base,folderId,patch))).toThrow(/reconciliation slice/)
-  }
-  const bumped=change(base,folderId,{version:2}).map(row=>row.payload.id===folderId?{...row,version:2}:row)
-  expect(()=>check(first,bumped)).toThrow(/reconciliation slice/)
-})
-it("retains old root linked capture and forbids root-to-folder frozen expansion",()=>{
-  const original=oldShape.slice(1).map(row=>{
-    const payload={...row.payload};delete payload.parentId;return {...row,payload}
-  })
-  const prior=versions(original)
-  expect(check(original,prior,original)).toEqual([])
-  expect(check(change(original,middle,{content:{markdown:"Old root edit"}}),prior,original)).toEqual([middle])
-  expect(()=>check(first,prior,original)).toThrow(/reconciliation slice/)
-  expect(()=>check(original,base,first)).toThrow(/reconciliation slice/)
-  for(const id of [root,middle,leaf])expect(()=>check(change(first,id,{parentId:other}))).toThrow(/reconciliation slice/)
-})
-
-it("rejects disconnected third note, duplicate or reversed endpoint pair, wrong folder, extra or missing link",()=>{
-  for(const patch of [
-    {source:root,target:middle},{source:middle,target:root},{source:third,target:third},
-    {source:other},{target:alias(third)},{target:folderId},{parentId:null},{parentId:other},{parentId:alias(folderId)},
-    {id:alias(leaf)},{properties:{startPoint:anchor(0,0),endPoint:{...anchor(1,1),isLocalOffset:false}}},
-  ]){
-    const rows=change(first,secondLink,patch)
-    expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
-  }
-  const badShapes=[first.filter(r=>r.payload.id!==secondLink),first.filter(r=>r.payload.id!==third),
-    change(first,third,{parentId:other}),change(first,third,{parentId:null}),change(first,third,{sheetParentId:middle})]
-  for(const rows of badShapes)expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
-  const withoutFolder=first.slice(1).map(row=>{const payload={...row.payload};delete payload.parentId;return {...row,payload}})
-  expect(()=>check(withoutFolder,versions(withoutFolder),withoutFolder)).toThrow(/reconciliation slice/)
-})
-it("accepts either direction and any middle vertex, but never changes a frozen connector",()=>{
-  for(const [a,b,c] of [[root,middle,third],[root,third,middle],[middle,root,third]]){
-    for(const reversed of [false,true]){
-      const rows=change(change(first,leaf,{source:reversed?b:a,target:reversed?a:b}),secondLink,{source:reversed?c:b,target:reversed?b:c})
-      expect(check(rows,versions(rows),rows)).toEqual([])
-    }
-  }
-  for(const patch of [{source:root,target:third},{source:third,target:middle},{label:{markdown:"Renamed second"}},{style:{groupIds:[],strokeColor:"#222222"}},{properties:{startPoint:anchor(5,0),endPoint:anchor(0,40)}}]){
-    expect(()=>check(change(first,secondLink,patch))).toThrow(/reconciliation slice/)
-    expect(()=>check(first,change(base,secondLink,patch))).toThrow(/reconciliation slice/)
-  }
-  const advanced=change(base,secondLink,{version:2}).map(row=>row.payload.id===secondLink?{...row,version:2}:row)
-  expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
-})
-it("retains old four-record shape and freezes the exact admitted count",()=>{
-  const prior=versions(oldShape)
-  expect(check(oldShape,prior,oldShape)).toEqual([])
-  expect(check(change(oldShape,root,{content:{markdown:"Old folder edit"}}),prior,oldShape)).toEqual([root])
-  expect(()=>check(first,prior,oldShape)).toThrow(/reconciliation slice/)
-  expect(()=>check(oldShape,base,first)).toThrow(/reconciliation slice/)
-})
-
-// The initial content-bearing tail may select any two notes. Subsequent
-// tails use the receipt-fenced canonical versions, never current text,
-// to recover the exact acknowledged participant set.
-for(const [a,b,c] of [[root,middle,third],[root,third,middle],[middle,third,root]])it("locks exact acknowledged pair "+a+" "+b,()=>{
-  const edited=change(change(first,a,{content:{markdown:"A"}}),b,{content:{markdown:"B"}})
-  const order=[a,b].sort((x,y)=>first.findIndex(r=>r.payload.id===x)-first.findIndex(r=>r.payload.id===y))
-  expect(check(edited)).toEqual(order)
-  expect(check(edited.slice().reverse(),base.slice().reverse(),first.slice().reverse())).toEqual([...order].reverse())
+for(const [a,b,c] of [[root,middle,third],[root,third,middle],[middle,third,root]])it("retains the acknowledged pair, not body values "+a,()=>{
+  const edited=pair(a,b)
+  expect(new Set(check(edited))).toEqual(new Set([a,b]))
   const committed:Previous[]=edited.map(row=>{const version=[a,b].includes(String(row.payload.id))?2:1;return {...row,version,payload:{...row.payload,version}}})
   expect(check(committed,committed)).toEqual([])
-  expect(check(change(committed,a,{content:{markdown:"A later"}}),committed)).toEqual([a])
-  expect(check(change(committed,b,{content:undefined}),committed)).toEqual([b])
-  const restored=committed.map(row=>[a,b].includes(String(row.payload.id))?{...row,version:3,payload:{...row.payload,version:3,content:{markdown:"Original body"}}}:row)
+  expect(check(edit(committed,a,"Later A"),committed)).toEqual([a])
+  expect(check(edit(committed,b,"Later B"),committed)).toEqual([b])
+  const restored:Previous[]=committed.map(row=>[a,b].includes(String(row.payload.id))?{...row,version:3,payload:{...row.payload,version:3,content:{markdown:"Original body"}}}:row)
   expect(check(restored,restored)).toEqual([])
-  expect(check(change(change(restored,a,{content:{markdown:"Later A"}}),b,{content:{markdown:"Later B"}}),restored)).toEqual(order)
-  expect(()=>check(change(restored,c,{content:{markdown:"Late outsider"}}),restored)).toThrow(/reconciliation slice/)
-  const single=change(base,a,{version:2,content:{markdown:"Original body"}}).map(row=>row.payload.id===a?{...row,version:2}:row)
-  expect(()=>check(change(single,b,{content:{markdown:"Late second"}}),single)).toThrow(/reconciliation slice/)
-  expect(()=>check(change(edited,secondLink,{style:{strokeColor:"#111111"}}))).toThrow(/reconciliation slice/)
+  expect(()=>check(edit(restored,c,"Late outsider"),restored)).toThrow(/reconciliation slice/)
+  expect(()=>check(edit(edited,c,"Third participant"))).toThrow(/reconciliation slice/)
+  const single=change(base,a,{version:2}).map(row=>row.payload.id===a?{...row,version:2}:row)
+  expect(()=>check(edit(single,b,"Late second"),single)).toThrow(/reconciliation slice/)
 })
-it("does not extend the older three- or four-record linked contracts",()=>{
-  for(const rows of [oldShape,oldShape.slice(1).map(row=>{const payload={...row.payload};delete payload.parentId;return {...row,payload}})]){
-    const both=change(change(rows,root,{content:{markdown:"A"}}),middle,{content:{markdown:"B"}})
-    expect(()=>check(both,versions(rows),rows)).toThrow(/reconciliation slice/)
-  }
-})
*** End Patch
