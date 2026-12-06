<!-- Archival display only: replace each standalone [SINGLE SPACE PATCH CONTEXT LINE] line with one U+0020 and remove this header to reproduce exact worker input. Original SHA256 5052c8c3741ddfe8e1a508cf5b2a993105313efab58980b52858fe80747a803f. -->
# Wave 136 exact implementation packet 07
Pinned base: eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad. Issue: https://github.com/drunkod/dim0/issues/112
Contract and acceptance: Independent account denied before sharing; explicitly invited Viewer board:read MCP tools cannot patch; exact list and individual get of all seven canonical records, exact root and inner folder parent/version, both connector endpoints, all five child parent IDs, both body edits and immutable third; outer layer excludes inner note body, navigate inner layer reload, open all three Sheets read-only. Same integrated Helium journey.
Source documentation/examples: https://github.com/drunkod/dim0/issues/112; https://github.com/drunkod/dim0/blob/eba95b3c/docs/migration/wave135/acceptance.md; https://github.com/drunkod/dim0/blob/93bf907d/docs/migration/wave134/acceptance.md; Wave85 actual nested Sub-board gestures; LocalSheetSyncAction and useHarnessSurfaceFromUrl
Your isolated non-Git output directory contains only centrally verified baseline templates listed below. No external input read is necessary. Use apply_patch for each supplied literal patch exactly as written, in order. All context and replacement lines are final. No shell pipes, no independent edits, no research, no tests, builds, dependencies, git, or delegation; do not change permissions. If a patch fails, stop and report. The integrator independently verifies every final byte, baseline, mode and exact inventory. Do not copy or modify the central checkout or expected files. Authorized input inventory: [{"path": "integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-viewer.mjs", "sha256": "5515b1c623f58f7288b9b2fe97d2f6749731a4cdfa8b2a28d496a23541f37ef2", "mode": "0644", "origin": "git:eba95b3c5fde997e2ff5a7ac3e94520350f5f9ad:integrations/patchboard/apps/web/test/helpers/wave135-linked-two-note-viewer.mjs"}]
Expected hashes: [{"path": "integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-viewer.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "55d04d16f41a2ea1ed31cd11003f017208b701707aecaffd54ef2c29debf7ce4", "mode": "0644"}]

*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/helpers/wave136-nested-linked-viewer.mjs
@@
 import {expect} from "@playwright/test";
 import {navigateStyled} from "./styled-navigation.mjs";
[SINGLE SPACE PATCH CONTEXT LINE]
-export async function verifyLinkedTwoNoteViewer({owner,viewer,origin,boardId,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt}){
+export async function verifyNestedLinkedViewer({owner,viewer,origin,boardId,outer,folder,root,link,leaf,third,secondLink,committed,editedBody,rootBody,thirdBody,editor,canonical,api,authorize,connect,success,opt}){
   const page=owner.page,view=viewer.page;
   assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
   assert.equal((await api(view,"canvas?board_id="+boardId)).status,403);
   const invite=await api(page,"invite",{board_id:boardId,role:"viewer"});
   assert.equal(invite.status,201);
   assert.equal((await api(view,"join",{board_id:boardId,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
-  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave135 independent linked two-note reader"));
+  const reader=await connect(await authorize(viewer,boardId,"board:read","Wave136 independent nested linked reader"));
   try{
     const names=(await reader.listTools()).tools.map(t=>t.name);
     assert.ok(!names.includes("patch_canvas_entity"));
@@
     const second=committed.find(r=>r.id===secondLink);
     assert.equal(second.kind,"link");assert.equal(second.version,1);
     assert.equal(second.payload.source,leaf);assert.equal(second.payload.target,third);
-    const rootFolder=committed.find(r=>r.id===folder);
-    assert.equal(rootFolder.payload.style.type,"folder");assert.equal(rootFolder.version,1);assert.equal(rootFolder.payload.parentId??null,null);
+    assert.equal(listed.entities.length,7);
+    const outerFolder=committed.find(r=>r.id===outer),innerFolder=committed.find(r=>r.id===folder);
+    assert.equal(outerFolder.kind,"node");assert.equal(outerFolder.payload.style.type,"folder");assert.equal(outerFolder.version,1);assert.equal(outerFolder.payload.parentId??null,null);
+    assert.equal(innerFolder.kind,"node");assert.equal(innerFolder.payload.style.type,"folder");assert.equal(innerFolder.version,1);assert.equal(innerFolder.payload.parentId,outer);
     for(const id of [root,leaf,link,third,secondLink])assert.equal(committed.find(r=>r.id===id).payload.parentId,folder);
     assert.deepEqual(await canonical(view),committed);
+    // Inspect both folder layers through the same independent viewer, then
+    // prove the original inner layer and all three notes are still readable.
+    await navigateStyled(view,origin+"/boards/"+boardId+"?root_id="+outer);
+    await expect(view).toHaveURL(url=>url.pathname==="/boards/"+boardId&&url.searchParams.get("root_id")===outer,opt);
+    await expect(view.getByText(rootBody,{exact:true})).toHaveCount(0,opt);
     await navigateStyled(view,origin+"/boards/"+boardId+"?root_id="+folder);
     await expect(view.getByText(rootBody,{exact:true})).toBeVisible(opt);
     await expect(view.getByText(editedBody,{exact:true})).toBeVisible(opt);
@@
       await expect(editor(view)).toContainText(body,opt);
       await expect(editor(view)).toHaveAttribute("contenteditable","false",opt);
     }
-    return {deniedBeforeSharing:true,independentViewerReload:true,readOnlyAllThreeNotes:true,mcpExactAllSix:true};
+    return {deniedBeforeSharing:true,independentViewerReload:true,readOnlyAllThreeNotes:true,mcpExactAllSeven:true,outerLayerChecked:true};
   }finally{await reader.close()}
 }
*** End Patch
