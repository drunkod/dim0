# Wave 134 exact implementation packet 01
Pinned base: 322978db76447c3251366a1ec15d3dae9da49c5a. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Extend only shared linkedAdoptionTailIds. Admit exactly six initial records: one immutable root folder, three live ordinary notes, two attached connectors in same exact folder. Previous/desired same count and IDs, board identity/alias/group/asset checks unchanged. Both link endpoints exact distinct note IDs, unique unordered pair (reject reverse duplicate), union of endpoints covers all three notes (connected). Finite offsets, immutable connectors/folder v1; single fixed body-only participant by acknowledged version. Preserve old count3/count4 semantics and wire bytes. No root multi-connector, mixed content, schemas, API or receipt format changes. Existing 6 callers and transaction reuse.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave133/acceptance.md; https://github.com/drunkod/dim0/blob/322978db/docs/migration/wave132/acceptance.md
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts", "sha256": "1f8ce41054d85a862ef29442eee5da31168d28e51333aae72795e2246c9d8768", "mode": "0644", "origin": "git:322978db76447c3251366a1ec15d3dae9da49c5a:integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts"}]
Expected hashes: [{"path": "integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts", "operation": "replace", "baseline_sha256": "1f8ce41054d85a862ef29442eee5da31168d28e51333aae72795e2246c9d8768", "expected_sha256": "5eb638658fef60782595916875ef362089bcccaf0d120a37a53639f1148e1733", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
@@
 export function hasLinkedAdoptionCapture(rows:readonly Entry[]):boolean{
   return rows.some(row=>row.kind==="link"||row.payload.type==="link")
 }
-const linkedInvalid=():never=>{throw new Error("Only two existing asset-free notes and one unchanged attached connector, at root or in the same single immutable root folder, with body-only edits to one note, are supported by this reconciliation slice")}
+const linkedInvalid=():never=>{throw new Error("Only two existing asset-free notes and one unchanged attached connector at root or in one immutable root folder, or three connected notes with two distinct unchanged connectors in one immutable root folder, with body-only edits to one note, are supported by this reconciliation slice")}
 export function linkedAdoptionTailIds(initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],boardId:string):string[]{
   const count=initial.length
-  if((count!==3&&count!==4)||previous.length!==count||desired.length!==count)return linkedInvalid()
+  if((count!==3&&count!==4&&count!==6)||previous.length!==count||desired.length!==count)return linkedInvalid()
   const folderRow=(row:Entry)=>row.kind==="node"&&row.payload.type==="note"&&style(row.payload).type==="folder"
   const validate=<T extends Entry>(rows:readonly T[])=>{
     const ids=new Set<string>()
@@
     const folders=rows.filter(folderRow)
     const notes=rows.filter(row=>ordinary(row)&&validSheetContent(row.payload,true))
     const links=rows.filter(row=>row.kind==="link"&&row.payload.type==="link")
-    if(notes.length!==2||links.length!==1||folders.length!==count-3)return linkedInvalid()
-    const link=links[0]!.payload,noteIds=new Set(notes.map(row=>row.payload.id))
-    if(!noteIds.has(link.source)||!noteIds.has(link.target)||link.source===link.target)return linkedInvalid()
-    if(folders.length===0){
+    const noteCount=count===6?3:2,linkCount=count===6?2:1,folderCount=count===3?0:1
+    if(notes.length!==noteCount||links.length!==linkCount||folders.length!==folderCount)return linkedInvalid()
+    const noteIds=new Set(notes.map(row=>String(row.payload.id)))
+    if(folderCount===0){
       // Preserve the exact existing three-record wire contract.
-      if(notes.some(row=>row.payload.parentId!=null)||Object.hasOwn(link,"parentId"))return linkedInvalid()
+      if(notes.some(row=>row.payload.parentId!=null)||links.some(row=>Object.hasOwn(row.payload,"parentId")))return linkedInvalid()
     }else{
       const folder=folders[0]!.payload
       // Canonical initial adoption normalizes aliases; this bounded capture
       // requires exact original raw IDs instead, including all parent links.
-      if(folder.parentId!=null||link.parentId!==folder.id||
+      if(folder.parentId!=null||links.some(row=>row.payload.parentId!==folder.id)||
         notes.some(row=>row.payload.parentId!==folder.id))return linkedInvalid()
     }
-    // Both endpoints must be actual attached offsets, not floating points.
-    for(const name of ["startPoint","endPoint"]){
-      const anchor=object(object(link.properties)[name]),position=object(anchor.position)
-      if(anchor.type!=="position"||anchor.isLocalOffset!==true||
-        typeof position.x!=="number"||!Number.isFinite(position.x)||
-        typeof position.y!=="number"||!Number.isFinite(position.y))return linkedInvalid()
-    }
+    const pairs=new Set<string>(),attached=new Set<string>()
+    for(const {payload:link} of links){
+      if(typeof link.source!=="string"||typeof link.target!=="string"||
+        !noteIds.has(link.source)||!noteIds.has(link.target)||link.source===link.target)return linkedInvalid()
+      // The exact raw endpoint IDs are already validated UUIDs. An unordered
+      // pair rejects a parallel connector even with reversed direction.
+      const pair=[link.source,link.target].sort().join(":")
+      if(pairs.has(pair))return linkedInvalid()
+      pairs.add(pair);attached.add(link.source);attached.add(link.target)
+      for(const name of ["startPoint","endPoint"]){
+        const anchor=object(object(link.properties)[name]),position=object(anchor.position)
+        if(anchor.type!=="position"||anchor.isLocalOffset!==true||
+          typeof position.x!=="number"||!Number.isFinite(position.x)||
+          typeof position.y!=="number"||!Number.isFinite(position.y))return linkedInvalid()
+      }
+    }
+    // In the only new shape (three vertices and two distinct unordered
+    // edges), complete endpoint coverage is equivalent to connectedness.
+    if(attached.size!==noteCount)return linkedInvalid()
     return new Map(rows.map(row=>[String(row.payload.id),row]))
   }
   const first=validate(initial),base=validate(previous),next=validate(desired)
*** End Patch
