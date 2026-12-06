# Wave 135 exact implementation packet 01
Pinned base: 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Only linkedAdoptionTailIds changes. Same frozen counts 3/4/6, shape/parent/connector guards; canonical previous rows with version>1 establish acknowledged IDs, union of prior participants and changed rows limited to two only for six-record capture, otherwise one. If any acknowledged ID exists, any newly edited note outside that exact set is invalid even after original body restoration. Return changed IDs only, preserving existing initial admission, write-loop and final verifier contracts. Existing exact fingerprints, receipt hashes and schema unchanged; server full baseline and latest receipt fence unchanged.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/0c169ec7/docs/migration/wave125/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md; current folderDocumentTextTailIds and reconcileBoardAdoptionTail
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts", "sha256": "5eb638658fef60782595916875ef362089bcccaf0d120a37a53639f1148e1733", "mode": "0644", "origin": "git:93bf907d63afc3a1f4939a7fd9473aa599e680e3:integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts"}]
Expected hashes: [{"path": "integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts", "operation": "replace", "baseline_sha256": "5eb638658fef60782595916875ef362089bcccaf0d120a37a53639f1148e1733", "expected_sha256": "81bf9a69c611463d3733fafa2d26530f30d62481cea1596ba7a89c8810399949", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail.ts
@@
 export function hasLinkedAdoptionCapture(rows:readonly Entry[]):boolean{
   return rows.some(row=>row.kind==="link"||row.payload.type==="link")
 }
-const linkedInvalid=():never=>{throw new Error("Only two existing asset-free notes and one unchanged attached connector at root or in one immutable root folder, or three connected notes with two distinct unchanged connectors in one immutable root folder, with body-only edits to one note, are supported by this reconciliation slice")}
+const linkedInvalid=():never=>{throw new Error("Only two existing asset-free notes and one unchanged attached connector at root or in one immutable root folder, or three connected notes with two distinct unchanged connectors in one immutable root folder, with body-only edits to one note (up to two in the six-record folder shape), are supported by this reconciliation slice")}
 export function linkedAdoptionTailIds(initial:readonly Entry[],previous:readonly Previous[],desired:readonly Entry[],boardId:string):string[]{
   const count=initial.length
   if((count!==3&&count!==4&&count!==6)||previous.length!==count||desired.length!==count)return linkedInvalid()
@@
   }
   const first=validate(initial),base=validate(previous),next=validate(desired)
   const participants=new Set<string>(),changed:string[]=[]
+  // As with the folder-PDF text tail, the first acknowledged content
+  // change fixes the participant set by canonical versions, not body values.
+  // The caller fences this exact baseline with the latest immutable receipt.
+  const acknowledged=new Set(previous.filter(row=>row.version>1).map(row=>row.payload.id))
+  const participantLimit=count===6?2:1
   for(const [id,original] of first){
     const old=base.get(id),updated=next.get(id)
     if(!old||!updated||old.kind!==original.kind||updated.kind!==original.kind)return linkedInvalid()
@@
         old.version===1&&stable(normalize(old.payload))!==stable(normalize(original.payload)))return linkedInvalid()
       const edit=stable(normalize(updated.payload))!==stable(normalize(old.payload))
       if(edit)changed.push(id)
-      if(old.version>1||edit)participants.add(id)
-      if(participants.size>1)return linkedInvalid()
+      if(old.version>1||edit){
+        participants.add(id)
+        if(participants.size>participantLimit||acknowledged.size>0&&!acknowledged.has(id))return linkedInvalid()
+      }
     }
   }
   return changed
*** End Patch
