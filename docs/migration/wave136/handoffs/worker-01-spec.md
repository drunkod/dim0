# Wave 136 exact implementation packet 01
Pinned base: eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Seven-record bounded shape: exactly two live immutable folders; exactly one root null/absent parent, exactly one direct child with parentId equal to raw root ID. Three ordinary notes and two attached distinct connected links all have parentId equal to raw child ID. Preserve both folders, note/connector metadata, all seven IDs and six parent relationships in every snapshot; immutable folder/link v1. Reject cycles, aliases, split graph, parent movement, extras. Same first-content acknowledged two-note lock as six-record shape; previous counts 3/4/6 unchanged; changed IDs returned only. Existing six caller gates, atomic transaction and receipts unchanged.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/eba95b3c/docs/migration/wave135/acceptance.md; https://github.com/drunkod/dim0/blob/0c169ec7/docs/migration/wave125/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts", "sha256": "81bf9a69c611463d3733fafa2d26530f30d62481cea1596ba7a89c8810399949", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts"}]
Expected hashes: [{"path": "integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts", "operation": "replace", "baseline_sha256": "81bf9a69c611463d3733fafa2d26530f30d62481cea1596ba7a89c8810399949", "expected_sha256": "2bfd5347909d4b53aae94369d97002e3e3efd9fb5d01c570e8e813cad3746ea3", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
@@
 export function hasLinkedAdoptionCapture(rows:readonly Entry[]):boolean{
   return rows.some(row=>row.kind==="link"||row.payload.type==="link")
 }
-const linkedInvalid=():never=>{throw new Error("Only two existing asset-free notes and one unchanged attached connector at root or in one immutable root folder, or three connected notes with two distinct unchanged connectors in one immutable root folder, with body-only edits to one note (up to two in the six-record folder shape), are supported by this reconciliation slice")}
+const linkedInvalid=():never=>{throw new Error("Only two existing asset-free notes and one unchanged attached connector at root or in one immutable root folder, or three connected notes with two distinct unchanged connectors in one immutable root folder or its single immutable child folder, with body-only edits to one note (up to two in the six- or seven-record folder shape), are supported by this reconciliation slice")}
 export function linkedAdoptionTailIds(initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],boardId:string):string[]{
   const count=initial.length
-  if((count!==3&&count!==4&&count!==6)||previous.length!==count||desired.length!==count)return linkedInvalid()
+  if((count!==3&&count!==4&&count!==6&&count!==7)||previous.length!==count||desired.length!==count)return linkedInvalid()
   const folderRow=(row:Entry)=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"
   const validate=<T extends Entry>(rows:readonly T[])=>{
     const ids=new Set<string>()
@@
     const folders=rows.filter(folderRow)
     const notes=rows.filter(row=>ordinary(row)&&validSheetContent(row.payload,true))
     const links=rows.filter(row=>row.kind==="link"&&row.payload.type==="link")
-    const noteCount=count===6?3:2,linkCount=count===6?2:1,folderCount=count===3?0:1
+    const noteCount=count>=6?3:2,linkCount=count>=6?2:1,folderCount=count===3?0:count===7?2:1
     if(notes.length!==noteCount||links.length!==linkCount||folders.length!==folderCount)return linkedInvalid()
     const noteIds=new Set(notes.map(row=>String(row.payload.id)))
     if(folderCount===0){
       // Preserve the exact existing three-record wire contract.
       if(notes.some(row=>row.payload.parentId!=null)||links.some(row=>Object.hasOwn(row.payload,"parentId")))return linkedInvalid()
     }else{
-      const folder=folders[0]!.payload
       // Canonical initial adoption normalizes aliases; this bounded capture
       // requires exact original raw IDs instead, including all parent links.
-      if(folder.parentId!=null||links.some(row=>row.payload.parentId!==folder.id)||
+      const roots=folders.filter(row=>row.payload.parentId==null)
+      if(roots.length!==1)return linkedInvalid()
+      const root=roots[0]!.payload
+      const folder=folderCount===2?folders.find(row=>row.payload.parentId===root.id)?.payload:root
+      if(!folder||links.some(row=>row.payload.parentId!==folder.id)||
         notes.some(row=>row.payload.parentId!==folder.id))return linkedInvalid()
     }
     const pairs=new Set<string>(),attached=new Set<string>()
@@
           typeof position.y!=="number"||!Number.isFinite(position.y))return linkedInvalid()
       }
     }
-    // In the only new shape (three vertices and two distinct unordered
+    // With three vertices and two distinct unordered
     // edges), complete endpoint coverage is equivalent to connectedness.
     if(attached.size!==noteCount)return linkedInvalid()
     return new Map(rows.map(row=>[String(row.payload.id),row]))
@@
   // change fixes the participant set by canonical versions, not body values.
   // The caller fences this exact baseline with the latest immutable receipt.
   const acknowledged=new Set(previous.filter(row=>row.version>1).map(row=>row.payload.id))
-  const participantLimit=count===6?2:1
+  const participantLimit=count>=6?2:1
   for(const [id,original] of first){
     const old=base.get(id),updated=next.get(id)
     if(!old||!updated||old.kind!==original.kind||updated.kind!==original.kind)return linkedInvalid()
*** End Patch
