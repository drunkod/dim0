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
 'import {staleAppletStateProof} from "./helpers/d57-stale-applet-state-proof.mjs";');
replace('const helium=(uiRegressions||assistant||typedAssistant||passiveNote||narrowChrome||rowEditing||sharedMiniAppState)&&process.argv.includes("--helium");',
 'const helium=process.argv.includes("--helium");');
replace('await execute("pnpm",["auth:migrate:private"],patchboard);',
 'await execute(join(patchboard,"apps/server/node_modules/.bin/auth"),["migrate","--config","./src/private-auth/auth.ts","--yes"],join(patchboard,"apps/server"));');
replace(':launch("pnpm",["--filter","@patchboard/server","exec","tsx","src/private-demo.ts"],patchboard,profile);',
 ':launch(process.execPath,["--import","tsx","src/private-demo.ts"],join(patchboard,"apps/server"),profile);');
replace('  if(uiRegressions){\n    stage="restore authenticated pages after offline snapshot";',
 '  if(process.argv.includes("--mini-app-lifecycle")){stage="D57 stale applet state proof";await staleAppletStateProof({owner,viewer:other,board,origin,api,authorize,connect,success,save,evidence,diagnostics,restart:async()=>{await op.goto("about:blank");await other.page.goto("about:blank");await stopClosedStore();await startBackend();}});}else if(uiRegressions){\n    stage="restore authenticated pages after offline snapshot";');
replace('else if(process.argv.includes("--mini-app-lifecycle"))await miniAppLifecycleProof({owner,editor:await account("Lifecycle Editor"),viewer:await account("Lifecycle Viewer"),board,origin,api,authorize,connect,success,save,evidence,diagnostics});',
 'else if(process.argv.includes("--mini-app-lifecycle"))throw Error("Unreachable legacy fixture dispatch");');
const temp=join(here,".d57-stale-applet-runner-"+process.pid+".mjs");
await writeFile(temp,source,{flag:"wx",mode:0o600});
try{
 const child=spawn(process.execPath,[temp,"--mini-app-lifecycle","--helium"],{stdio:"inherit",env:process.env});
 const [code,signal]=await once(child,"exit");if(signal)throw Error("runner signal "+signal);if(code!==0){process.exitCode=code??1;}else{const evidence=process.env.DIM0_PERSISTENT_CATALOG_EVIDENCE;assert.ok(evidence,"explicit evidence directory required");const proof=JSON.parse(await readFile(join(evidence,"d57-stale-applet-state-result.json"),"utf8"));assert.equal(proof.stateVersion,1);assert.equal(proof.canvasVersion,1);assert.equal(proof.nativeStateRequests,1);assert.equal(proof.unchangedCanvas,true);assert.equal(proof.nativeComposer,true);assert.equal(proof.mcpError,"VERSION_CONFLICT");assert.equal(proof.unchangedCanonical,true);process.exitCode=0;}
}finally{await rm(temp,{force:true});}
