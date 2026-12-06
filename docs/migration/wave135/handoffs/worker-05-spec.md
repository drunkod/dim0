# Wave 135 exact implementation packet 05
Pinned base: 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Update only intentionally superseded two-edited-note negative assertion to three edited notes; preserve all 5760 permutation cases and other original negative assertions. New three pair combinations, reversed ordering, later independent edits or clear, exact fixed set after restoration, third or late-second reject, immutable second connector and old 3/4 shapes unchanged.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/0c169ec7/docs/migration/wave125/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts", "sha256": "59c7611e3974eefc7a4b8c297b427c0f21bb5ac4b146a6d3baf538fa042b0cce", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts"}]
Expected hashes: [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts", "operation": "replace", "baseline_sha256": "59c7611e3974eefc7a4b8c297b427c0f21bb5ac4b146a6d3baf538fa042b0cce", "expected_sha256": "9aae7753919060854fe531c98643ef5bd36ae16c746d7843f17b52c89cc20381", "mode": "0644"}]

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts
@@
     change(first,folderId,{style:{type:"sheet"}}),change(first,folderId,{id:alias(root)}),change(first,folderId,{label:{markdown:"blob:asset"}})])
     expect(()=>check(rows,versions(rows),rows)).toThrow(/reconciliation slice/)
 })
-it("rejects any changed connector payload, endpoint reversal, version, note metadata and two edited notes",()=>{
+it("rejects any changed connector payload, endpoint reversal, version, note metadata and three edited notes",()=>{
   for(const patch of [{source:middle,target:root},{label:{markdown:"Changed"}},{style:{strokeColor:"#123456"}},{properties:{startPoint:anchor(10,0),endPoint:anchor(0,40)}}]){
     expect(()=>check(change(first,leaf,patch))).toThrow(/reconciliation slice/)
     expect(()=>check(first,change(base,leaf,patch))).toThrow(/reconciliation slice/)
   }
   const advanced=change(base,leaf,{version:2}).map(row=>row.kind==="link"?{...row,version:2}:row)
   expect(()=>check(first,advanced)).toThrow(/reconciliation slice/)
-  expect(()=>check(change(change(first,root,{content:{markdown:"A"}}),middle,{content:{markdown:"B"}}))).toThrow(/reconciliation slice/)
+  expect(()=>check(change(change(change(first,root,{content:{markdown:"A"}}),middle,{content:{markdown:"B"}}),third,{content:{markdown:"C"}}))).toThrow(/reconciliation slice/)
   for(const patch of [{label:{markdown:"Changed title"}},{content:{markdown:":::page "+other}},{content:{markdown:"blob:asset"}},{content:{markdown:"x".repeat(16001)}}])
     expect(()=>check(change(first,root,patch))).toThrow(/reconciliation slice/)
   expect(()=>check(first,versions(first.slice(0,2)),first.slice(0,2))).toThrow(/reconciliation slice/)
@@
   expect(()=>check(first,prior,oldShape)).toThrow(/reconciliation slice/)
   expect(()=>check(oldShape,base,first)).toThrow(/reconciliation slice/)
 })
+
+// The initial content-bearing tail may select any two notes. Subsequent
+// tails use the receipt-fenced canonical versions, never current text,
+// to recover the exact acknowledged participant set.
+for(const [a,b,c] of [[root,middle,third],[root,third,middle],[middle,third,root]])it("locks exact acknowledged pair "+a+" "+b,()=>{
+  const edited=change(change(first,a,{content:{markdown:"A"}}),b,{content:{markdown:"B"}})
+  const order=[a,b].sort((x,y)=>first.findIndex(r=>r.payload.id===x)-first.findIndex(r=>r.payload.id===y))
+  expect(check(edited)).toEqual(order)
+  expect(check(edited.slice().reverse(),base.slice().reverse(),first.slice().reverse())).toEqual([...order].reverse())
+  const committed=edited.map(row=>{const version=[a,b].includes(String(row.payload.id))?2:1;return {...row,version,payload:{...row.payload,version}}})
+  expect(check(committed,committed)).toEqual([])
+  expect(check(change(committed,a,{content:{markdown:"A later"}}),committed)).toEqual([a])
+  expect(check(change(committed,b,{content:undefined}),committed)).toEqual([b])
+  const restored=committed.map(row=>[a,b].includes(String(row.payload.id))?{...row,version:3,payload:{...row.payload,version:3,content:{markdown:"Original body"}}}:row)
+  expect(check(restored,restored)).toEqual([])
+  expect(check(change(change(restored,a,{content:{markdown:"Later A"}}),b,{content:{markdown:"Later B"}}),restored)).toEqual(order)
+  expect(()=>check(change(restored,c,{content:{markdown:"Late outsider"}}),restored)).toThrow(/reconciliation slice/)
+  const single=change(base,a,{version:2,content:{markdown:"Original body"}}).map(row=>row.payload.id===a?{...row,version:2}:row)
+  expect(()=>check(change(single,b,{content:{markdown:"Late second"}}),single)).toThrow(/reconciliation slice/)
+  expect(()=>check(change(edited,secondLink,{style:{strokeColor:"#111111"}}))).toThrow(/reconciliation slice/)
+})
+it("does not extend the older three- or four-record linked contracts",()=>{
+  for(const rows of [oldShape,oldShape.slice(1).map(row=>{const payload={...row.payload};delete payload.parentId;return {...row,payload}})]){
+    const both=change(change(rows,root,{content:{markdown:"A"}}),middle,{content:{markdown:"B"}})
+    expect(()=>check(both,versions(rows),rows)).toThrow(/reconciliation slice/)
+  }
+})
*** End Patch
