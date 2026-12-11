/** Manual narrow proof derived from the exact pinned existing synthetic runner.
 * Do not change the original runner or other scenarios. No dependency installs. */
import assert from "node:assert/strict";
import {readFile,writeFile,rm} from "node:fs/promises";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {dirname,join} from "node:path";
import {spawn} from "node:child_process";
import {once} from "node:events";
const here=dirname(fileURLToPath(import.meta.url));
const file=join(here,"native-persistent-text-catalog-proof.mjs");
let source=await readFile(file,"utf8");
assert.equal(createHash("sha256").update(source).digest("hex"),"9ffd566e8d089cba0dea6c43290cf45b8635fac55b18a1547942911af75ebdd9");
const replace=(a,b)=>{assert.equal(source.split(a).length,2,"pinned runner anchor changed");source=source.replace(a,b);};
replace('import {miniAppLifecycleProof} from "./helpers/mini-app-lifecycle-proof.mjs";',
 'import {miniAppSourceNativeProof} from "./helpers/mini-app-source-native-proof.mjs";');
replace('const helium=(uiRegressions||assistant||typedAssistant||passiveNote||narrowChrome||rowEditing||sharedMiniAppState)&&process.argv.includes("--helium");',
 'const helium=process.argv.includes("--helium");');
replace('await execute("pnpm",["auth:migrate:private"],patchboard);',
 'await execute(join(patchboard,"apps/server/node_modules/.bin/auth"),["migrate","--config","./src/private-auth/auth.ts","--yes"],join(patchboard,"apps/server"));');
replace(':launch("pnpm",["--filter","@patchboard/server","exec","tsx","src/private-demo.ts"],patchboard,profile);',
 ':launch(process.execPath,["--import","tsx","src/private-demo.ts"],join(patchboard,"apps/server"),profile);');
replace('  if(uiRegressions){\n    stage="restore authenticated pages after offline snapshot";',
 '  if(process.argv.includes("--mini-app-lifecycle")){stage="Mini-app source native proof";await miniAppSourceNativeProof({owner,viewer:other,board,origin,api,authorize,connect,success,save,evidence,diagnostics,restart:async()=>{await op.goto("about:blank");await other.page.goto("about:blank");await stopClosedStore();await startBackend();}});}else if(uiRegressions){\n    stage="restore authenticated pages after offline snapshot";');
replace('else if(process.argv.includes("--mini-app-lifecycle"))await miniAppLifecycleProof({owner,editor:await account("Lifecycle Editor"),viewer:await account("Lifecycle Viewer"),board,origin,api,authorize,connect,success,save,evidence,diagnostics});',
 'else if(process.argv.includes("--mini-app-lifecycle"))throw Error("Unreachable legacy fixture dispatch");');
// Optional exact previously built product artifact for the paired qualification.
// The two independent workers differ only in their test files.
if(process.env.DIM0_MINIAPP_PREBUILT_DIST){
 const dist=process.env.DIM0_MINIAPP_PREBUILT_DIST;
 const manifest=await readFile(process.env.DIM0_MINIAPP_PREBUILT_MANIFEST,"utf8");
 const provenance=await readFile(process.env.DIM0_MINIAPP_PREBUILT_PROVENANCE,"utf8");
 assert.equal(provenance.trim(),"Product prerequisite tree 7e3444ce70c99f6554672df3bb979899d4fd6e05");
 assert.equal(createHash("sha256").update(manifest).digest("hex"),"f10c543692fd384fe7d8e09098ae7a74422f55fe214d79b2cb8b418766369293");
 const entries=manifest.trimEnd().split("\n");assert.equal(entries.length,696);
 for(const row of entries){const match=/^([a-f0-9]{64})  (\.\/.+)$/.exec(row);assert.ok(match);assert.ok(!match[2].split("/").includes(".."));assert.equal(createHash("sha256").update(await readFile(join(dist,match[2]))).digest("hex"),match[1]);}
 const start='  const buildDir=join(root,"native-persistent-"+sharing);\n';
 const end='  await execute(vite,["build","--outDir",buildDir],webui,{VITE_DIM0_PERSISTENT_FILTERED_SHARING:sharing});\n';
 assert.equal(source.split(start).length,2);assert.equal(source.split(end).length,2);
 const a=source.indexOf(start),b=source.indexOf(end,a)+end.length;assert.ok(b>a);
 source=source.slice(0,a)+'  const buildDir='+JSON.stringify(dist)+';\n'+source.slice(b);
 console.log("MINIAPP_PREBUILT_BYTES_VERIFIED",entries.length);
}
const temp=join(here,".mini-app-source-native-runner-"+process.pid+".mjs");
await writeFile(temp,source,{flag:"wx",mode:0o600});
try{
 const child=spawn(process.execPath,[temp,"--mini-app-lifecycle","--helium"],{stdio:"inherit",env:process.env});
 const [code,signal]=await once(child,"exit");if(signal)throw Error("runner signal "+signal);if(code!==0){process.exitCode=code??1;}else{const evidence=process.env.DIM0_PERSISTENT_CATALOG_EVIDENCE;assert.ok(evidence,"explicit evidence directory required");const proof=JSON.parse(await readFile(join(evidence,"miniapp-native-result.json"),"utf8"));assert.equal(proof.version,2);assert.equal(proof.nativeComposer,true);process.exitCode=0;}
}finally{await rm(temp,{force:true});}
