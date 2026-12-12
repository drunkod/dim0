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
// Keep exact pins for either merge order of the audited runner changes.
// A runner using the extracted origin guard also requires the exact guard.
const originGuardSha256="0c1dbb6db715256fbc9c477d7f045a65628de632d5e723a05836ba283a80ff3b";
const runnerPins=new Map([
 ["e91766d604b72c2f2541e66f049d75430939cfe422026714083b1d424bc85cb2",null], // base
 ["fb63fbdcefa9f9ea028f610a17eb800b48fee3a39adb14a2f9a4cfad333478be",null], // #327
 ["89db02f3f09c65b432a37ca76ab55a55b6dc5a4b2056842a0000851ae9c0bdf9",originGuardSha256], // #354
 ["600d701af417d048ad914e6a944fa1c3717dbe54def760425b94ebd3243b91c9",originGuardSha256], // both
]);
let source=await readFile(join(here,"native-persistent-text-catalog-proof.mjs"),"utf8");
const pinnedSourceSha256=sha256(source);
assert.ok(runnerPins.has(pinnedSourceSha256),"D112 pinned runner source changed");
const guardPin=runnerPins.get(pinnedSourceSha256);
if(guardPin){
 const guard=await readFile(join(here,"helpers/restrict-browser-origins.mjs"));
 assert.equal(sha256(guard),guardPin,"D112 pinned origin helper changed");
}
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
