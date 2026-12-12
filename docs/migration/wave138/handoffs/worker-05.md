Typewriter packet 05; pinned main e3266f4054f976414bbbbcbf5ba75716fb425767
Issue https://github.com/drunkod/dim0/issues/49; authority #110 https://github.com/drunkod/dim0/issues/110. Existing implementation: https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/node-types/mini-app/view.tsx and https://github.com/drunkod/dim0/blob/e3266f40/webui/src/features/board/harness/export/export-selection-image.ts . Prior evidence: https://github.com/drunkod/dim0/blob/5478860e/docs/migration/wave136/49-closeout-review.md . Add only the existing --canvas-caption-export proof entrypoint on main and allow the two existing clean-start authority flags to use installed Helium without selecting unrelated UI branches.
This is the complete architect-authored literal change. The isolated workspace contains the exact baseline if replacing. Apply ONLY the following literal patch with apply_patch in current directory. Do not design, independently edit, read external files, build, test, install, use git or spawn agents. Stop on failure; never improvise. Integrator independently verifies bytes, SHA-256, mode and inventory before integration.
Manifest {"task_id": "wave138-05", "base_revision": "e3266f4054f976414bbbbcbf5ba75716fb425767", "files": [{"path": "integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs", "operation": "replace", "baseline_sha256": "c4e0a6559cdb21f5a1b8a9403a639cffa9c978f4c19605bfa07eeeca2f5d7e60", "expected_sha256": "3a63a9d1711b8da356ace99fd4d8822ecf4d26952b5ce9735cd857e0efa4c43c", "mode": "0644"}], "deletions": []}
*** Begin Patch
*** Update File: integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
@@
 import {canvasCaptionArrivalProof} from "./helpers/canvas-caption-arrival-proof.mjs";
 import {canvasViewerOrderProof} from "./helpers/canvas-viewer-order-proof.mjs";
 import {canvasCaptionEditProof} from "./helpers/canvas-caption-edit-proof.mjs";
+import {canvasCaptionExportProof} from "./helpers/canvas-caption-export-proof.mjs";
 import {canvasOverviewEdgesProof} from "./helpers/canvas-overview-edges-proof.mjs";
 import {viewportVisionProof} from "./helpers/viewport-vision-proof.mjs";
 import {imageAssetProof} from "./helpers/image-asset-proof.mjs";
@@
 const assistant=process.argv.includes("--assistant");
 const uiRegressions=process.argv.includes("--ui-regressions");
 const typedAssistant=process.argv.includes("--assistant-typed-qa");
-const helium=(uiRegressions||assistant||typedAssistant||passiveNote||narrowChrome||rowEditing||sharedMiniAppState)&&process.argv.includes("--helium");
+const captionExport=process.argv.includes("--canvas-caption-export");
+const helium=(captionExport||wave110Audit||wave120||uiRegressions||assistant||typedAssistant||passiveNote||narrowChrome||rowEditing||sharedMiniAppState)&&process.argv.includes("--helium");
 const persistentMcp=process.argv.includes("--persistent-mcp");
 const filteredSharing=process.argv.includes("--filtered-sharing");
 const patchboard=resolve(fileURLToPath(new URL("../../../",import.meta.url)));
@@
 }
 async function startFrontend(sharing=filteredSharing||presentation||restoreRehearsal||narrowChrome||passiveNote||sharedMiniAppState?"1":"0"){
   const buildDir=join(root,"native-persistent-"+sharing);
-  if(process.argv.includes("--canvas-layout-geometry")||process.argv.includes("--canvas-containment")||process.argv.includes("--canvas-caption-arrival")||process.argv.includes("--canvas-caption-edit")||sharedMiniAppState||process.argv.includes("--mini-app-lifecycle"))await execute(vite,["build","--config","vite.mini-app.config.ts"],webui);
+  if(captionExport||process.argv.includes("--canvas-layout-geometry")||process.argv.includes("--canvas-containment")||process.argv.includes("--canvas-caption-arrival")||process.argv.includes("--canvas-caption-edit")||sharedMiniAppState||process.argv.includes("--mini-app-lifecycle"))await execute(vite,["build","--config","vite.mini-app.config.ts"],webui);
   await execute(vite,["build","--outDir",buildDir],webui,{VITE_DIM0_PERSISTENT_FILTERED_SHARING:sharing});
   frontend=launch(vite,["preview","--outDir",buildDir,"--host","127.0.0.1","--port",String(uiPort),"--strictPort"],webui,{PATCHBOARD_PERSISTENT_TEXT_CATALOG:"1"});
   await ready(frontend,origin+"/signup");
@@
     assert.deepEqual(counts(initialSnapshot),zero);
   }

-  if(uiRegressions){
+  if(captionExport){
+    assert.ok(helium,"Combined caption export requires installed Helium");
+    stage="combined caption export and text inset";
+    await canvasCaptionExportProof({owner,board,origin,authorize,connect,success,save,evidence});
+  }else if(uiRegressions){
     stage="restore authenticated pages after offline snapshot";
     await navigateStyled(op,origin+"/boards/"+board);
     await expect(op.getByRole("button",{name:"Share this board"})).toBeVisible(options);
*** End Patch
