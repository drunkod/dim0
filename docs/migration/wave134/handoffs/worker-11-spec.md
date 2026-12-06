# Wave134 corrective packet 11
Issue https://github.com/drunkod/dim0/issues/112. Pinned base 322978db76447c3251366a1ec15d3dae9da49c5a. Exact fixture-only timeout partition; preserve 5760 assertions and timeout. Authorized input inventory [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts", "sha256": "a6ade86fb8c20825c369cc03d3bacdc6db509e8fe99db0d35acb58e1151b9a4c", "mode": "0644", "origin": "verified worker-05 at pinned base 322978db76447c3251366a1ec15d3dae9da49c5a"}]. Use apply_patch with the literal patch below exactly once inside your isolated workspace. No external reads, independent design, tests, builds, dependencies, git, or delegation. Stop on failure. Expected final SHA256 c5cf4510b833ed00863c68e26cf6aee8937bd95cbee51fd032813e82992e6fa1.

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts
@@
 const permutations=<T,>(rows:readonly T[]):T[][]=>rows.length===0?[[]]:rows.flatMap((row,i)=>permutations(rows.filter((_,j)=>i!==j)).map(tail=>[row,...tail]))
 const base=versions(first)
 const check=(next:readonly Entry[],previous:readonly Previous[]=base,initial:readonly Entry[]=first)=>linkedAdoptionTailIds(initial,previous,next,board)
-it("accepts every input order and each of the three single notes without changing either connector",()=>{
-  for(const a of permutations(first))for(const [b,c] of [[base,first],[base.slice().reverse(),first.slice().reverse()]] as const){
-    expect(check(c,b,a)).toEqual([])
-    for(const id of [root,middle,third])expect(check(change(c,id,{content:{markdown:"Edited"}}),b,a)).toEqual([id])
-  }
+for(const reversed of [false,true])for(const id of [null,root,middle,third])it("accepts all 720 initial orders; reversed="+reversed+"; participant="+String(id),()=>{
+  const b=reversed?base.slice().reverse():base
+  const c=reversed?first.slice().reverse():first
+  const next=id===null?c:change(c,id,{content:{markdown:"Edited"}})
+  for(const a of permutations(first))expect(check(next,b,a)).toEqual(id===null?[]:[id])
 })
 for(const id of [root,middle,third])it("keeps the acknowledged participant fixed even after clear and restore "+id,()=>{
   const sibling=id===root?middle:root
*** End Patch
