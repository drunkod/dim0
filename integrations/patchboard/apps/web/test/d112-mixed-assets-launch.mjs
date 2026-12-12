// Narrow manual acceptance derived from the exact pinned main runner.
import assert from "node:assert/strict";
import {readFile,writeFile,rm} from "node:fs/promises";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {dirname,join} from "node:path";
import {spawn,spawnSync} from "node:child_process";
import {once} from "node:events";
const here=dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
assert.ok(args.length===0||(args.length===1&&args[0]==="--check-source"),"usage: node d112-mixed-assets-launch.mjs [--check-source]");
const sha256=value=>createHash("sha256").update(value).digest("hex");
const pinnedSourceSha256="e91766d604b72c2f2541e66f049d75430939cfe422026714083b1d424bc85cb2";
let source=await readFile(join(here,"native-persistent-text-catalog-proof.mjs"),"utf8");
assert.equal(sha256(source),pinnedSourceSha256,"D112 pinned runner source changed");
const replace=(a,b)=>{assert.equal(source.split(a).length,2,"pinned runner anchor changed: "+a);source=source.replace(a,b);};
source='import {mixedLinkedAssetsProof} from "./helpers/d112-mixed-linked-assets-proof.mjs";\n'+source;
replace('const helium=(captionExport||wave110Audit||wave120||uiRegressions||assistant||typedAssistant||passiveNote||narrowChrome||rowEditing||sharedMiniAppState)&&process.argv.includes("--helium");','const helium=true;');
replace('const pwaEnabled=wave89Continuity','const pwaEnabled=true||wave89Continuity');
replace('const persistentBrowserOptions=()=>(wave78Restart||wave79ServiceRun||wave83Continuity||wave84Continuity||wave85Continuity||wave86Continuity||wave87Continuity||wave88Continuity||wave89Continuity)&&helium?', 'const persistentBrowserOptions=()=>helium?');
replace('await execute("pnpm",["auth:migrate:private"],patchboard);','await execute(join(patchboard,"apps/server/node_modules/.bin/auth"),["migrate","--config","./src/private-auth/auth.ts","--yes"],join(patchboard,"apps/server"));');
replace(':launch("pnpm",["--filter","@patchboard/server","exec","tsx","src/private-demo.ts"],patchboard,profile);',':launch(process.execPath,["--import","tsx","src/private-demo.ts"],join(patchboard,"apps/server"),profile);');
replace('if(offlineNoteConflict)await runOfflineNoteConflictProof({owner,editor:other,board,origin,api,authorize,connect,success,save,evidence,diagnostics,restartOwner:()=>restartOwnerProfile(owner)});',
 'if(offlineNoteConflict){stage="d112 mixed assets target proof";await mixedLinkedAssetsProof({owner,editor:other,viewer:await account("d112 mixed independent Viewer"),board,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});}');
if(args[0]==="--check-source"){
 const check=spawnSync(process.execPath,["--check","--input-type=module"],{input:source,encoding:"utf8",env:{}});
 assert.ifError(check.error);
 assert.equal(check.status,0,check.stderr);
 console.log("D112_MIXED_ASSETS_SOURCE_OK",JSON.stringify({pinnedSourceSha256,derivedSourceSha256:sha256(source)}));
}else{
 const temp=join(here,".d112-mixed-runner-"+process.pid+".mjs");
 await writeFile(temp,source,{flag:"wx",mode:0o600});
 try{
  const child=spawn(process.execPath,[temp,"--offline-note-conflict","--helium"],{stdio:"inherit",env:process.env});
  const [code,signal]=await once(child,"exit");if(signal)throw Error("runner signal "+signal);
  if(code!==0)process.exitCode=code??1;
  else{const proof=JSON.parse(await readFile(join(process.env.DIM0_PERSISTENT_CATALOG_EVIDENCE,"d112-mixed-assets-result.json"),"utf8"));assert.ok(proof.independentOAuthViewer);process.exitCode=0;}
 }finally{await rm(temp,{force:true});}
}
