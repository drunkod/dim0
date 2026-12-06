# Wave 134 exact implementation packet 05
Pinned base: 322978db76447c3251366a1ec15d3dae9da49c5a. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Validator matrix: all 720 initial input orders with ordinary/reversed baseline and desired; three possible fixed participants, all center vertices/directions; reverse duplicate and same-direction duplicate connector pair, disconnected note, alias/floating/dangling/cross-folder endpoints, parent/link/folder mutation, second connector version, no root multi-connector, missing or extra records, frozen four/six count incompatibility. Existing old root and folder tests unchanged.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave133/acceptance.md; https://github.com/drunkod/dim0/blob/fb25db47/docs/migration/wave132/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts", "sha256": "1684276befa1e48a6066326b83d60bb16a77c58f4a4650b3aed4eac3a60ca61a", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:webui/src/features/board/jazz/jazz-adoption-linked-folder-validator.test.ts"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts", "operation": "create", "baseline_sha256": null, "expected_sha256": "a6ade86fb8c20825c369cc03d3bacdc6db509e8fe99db0d35acb58e1151b9a4c", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts
@@
 const connector:Entry={kind:"link",payload:{id:leaf,type:"link",graphUid:board,version:7,source:root,target:middle,style:{groupIds:[],strokeColor:"#abcdef"},label:{markdown:"Connection"},properties:{startPoint:anchor(100,30),endPoint:anchor(0,40),edgeControlPoint:{type:"position"}}}}
 const folderId="55555555555545558555555555555555"
 const folder:Entry={kind:"node",payload:{id:folderId,graphUid:board,type:"note",version:7,style:{type:"folder",groupIds:[]},label:{markdown:"Original folder",color:"#abcdef"}}}
-const first=[folder,...[node(root),node(middle),connector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
+const third="66666666666646668666666666666666"
+const secondLink="77777777777747778777777777777777"
+const secondConnector:Entry={...connector,payload:{...connector.payload,id:secondLink,source:middle,target:third,label:{markdown:"Second connector"}}}
+const oldShape=[folder,...[node(root),node(middle),connector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
+const first=[...oldShape,...[node(third),secondConnector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
 const versions=(rows:readonly Entry[]):Previous[]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
 const change=<T extends Entry>(rows:readonly T[],id:string,patch:Record<string,unknown>):T[]=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
 const alias=(id:string)=>id.slice(0,8)+"-"+id.slice(8,12)+"-"+id.slice(12,16)+"-"+id.slice(16,20)+"-"+id.slice(20)
 const permutations=<T,>(rows:readonly T[]):T[][]=>rows.length===0?[[]]:rows.flatMap((row,i)=>permutations(rows.filter((_,j)=>i!==j)).map(tail=>[row,...tail]))
 const base=versions(first)
 const check=(next:readonly Entry[],previous:readonly Previous[]=base,initial:readonly Entry[]=first)=>linkedAdoptionTailIds(initial,previous,next,board)
-it("accepts every input order and either single note without changing the connector",()=>{
+it("accepts every input order and each of the three single notes without changing either connector",()=>{
   for(const a of permutations(first))for(const [b,c] of [[base,first],[base.slice().reverse(),first.slice().reverse()]] as const){
     expect(check(c,b,a)).toEqual([])
-    for(const id of [root,middle])expect(check(change(c,id,{content:{markdown:"Edited"}}),b,a)).toEqual([id])
+    for(const id of [root,middle,third])expect(check(change(c,id,{content:{markdown:"Edited"}}),b,a)).toEqual([id])
   }
 })
-for(const id of [root,middle])it("keeps the acknowledged participant fixed even after clear and restore "+id,()=>{
+for(const id of [root,middle,third])it("keeps the acknowledged participant fixed even after clear and restore "+id,()=>{
   const sibling=id===root?middle:root
   const advance=(v:number,content:unknown)=>change(base,id,{version:v,content}).map(row=>row.payload.id===id?{...row,version:v}:row)
   const committed=advance(2,{markdown:"New"})
@@
   expect(()=>check(first,bumped)).toThrow(/reconciliation slice/)
 })
 it("retains old root linked capture and forbids root-to-folder frozen expansion",()=>{
-  const original=first.slice(1).map(row=>{
+  const original=oldShape.slice(1).map(row=>{
     const payload={...row.payload};delete payload.parentId;return {...row,payload}
   })
   const prior=versions(original)
@@
   expect(()=>check(original,base,first)).toThrow(/reconciliation slice/)
   for(const id of [root,middle,leaf])expect(()=>check(change(first,id,{parentId:other}))).toThrow(/reconciliation slice/)
 })
+
+it("rejects disconnected third note, duplicate or reversed endpoint pair, wrong folder, extra or missing link",()=>{
+  for(const patch of [
+    {source:root,target:middle},{source:middle,target:root},{source:third,target:third},
+    {source:other},{target:alias(third)},{target:folderId},{parentId:null},{parentId:other},{parentId:alias(folderId)},
+    {id:alias(leaf)},{properties:{startPoint:anchor(0,0),endPoint:{...anchor(1,1),isLocalOffset:false}}},
+  ]){
+    const rows=change(first,secondLink,patch)
+    expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
+  }
+  const badShapes=[first.filter(r=>r.payload.id!==secondLink),first.filter(r=>r.payload.id!==third),
+    change(first,third,{parentId:other}),change(first,third,{parentId:null}),change(first,third,{sheetParentId:middle})]
+  for(const rows of badShapes)expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
+  const withoutFolder=first.slice(1).map(row=>{const payload={...row.payload};delete payload.parentId;return {...row,payload}})
+  expect(()=>check(withoutFolder,versions(withoutFolder),withoutFolder)).toThrow(/reconciliation slice/)
+})
+it("accepts either direction and any middle vertex, but never changes a frozen connector",()=>{
+  for(const [a,b,c] of [[root,middle,third],[root,third,middle],[middle,root,third]]){
+    for(const reversed of [false,true]){
+      const rows=change(change(first,leaf,{source:reversed?b:a,target:reversed?a:b}),secondLink,{source:reversed?c:b,target:reversed?b:c})
+      expect(check(rows,versions(rows),rows)).toEqual([])
+    }
+  }
+  for(const patch of [{source:root,target:third},{source:third,target:middle},{label:{markdown:"Renamed second"}},{style:{groupIds:[],strokeColor:"#222222"}},{properties:{startPoint:anchor(5,0),endPoint:anchor(0,40)}}]){
+    expect(()=>check(change(first,secondLink,patch))).toThrow(/reconciliation slice/)
+    expect(()=>check(first,change(base,secondLink,patch))).toThrow(/reconciliation slice/)
+  }
+  const advanced=change(base,secondLink,{version:2}).map(row=>row.payload.id===secondLink?{...row,version:2}:row)
+  expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
+})
+it("retains old four-record shape and freezes the exact admitted count",()=>{
+  const prior=versions(oldShape)
+  expect(check(oldShape,prior,oldShape)).toEqual([])
+  expect(check(change(oldShape,root,{content:{markdown:"Old folder edit"}}),prior,oldShape)).toEqual([root])
+  expect(()=>check(first,prior,oldShape)).toThrow(/reconciliation slice/)
+  expect(()=>check(oldShape,base,first)).toThrow(/reconciliation slice/)
+})
*** End Patch
