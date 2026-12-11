// Bundle the unchanged native mini-app syntax validator and its pinned parser.
import {build} from "esbuild";
import {readFileSync,writeFileSync,readdirSync,existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname,resolve,relative} from "node:path";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const output=resolve(root,"../integrations/patchboard/apps/server/src/generated/mini-app-validator.mjs");
const licenses=output+".LICENSES.txt";
const lock=JSON.parse(readFileSync(resolve(root,"package-lock.json"),"utf8"));
const result=await build({
 absWorkingDir:root,stdin:{contents:'export { validateMiniAppSource } from "./src/features/mini-app/validate.ts"',resolveDir:root,sourcefile:"jazz-mini-app-validator-entry.ts",loader:"ts"},
 tsconfig:"tsconfig.app.json",bundle:true,write:false,format:"esm",platform:"node",target:"es2022",minify:true,metafile:true,preserveSymlinks:true,
 banner:{js:'// Generated from webui/src/features/mini-app/validate.ts. Run node scripts/generate-jazz-mini-app-validator.mjs from webui.\nimport {createRequire as __miniAppCreateRequire} from "node:module"; const require=__miniAppCreateRequire(import.meta.url);'},
 legalComments:"inline"
});
const packagePaths=new Set();
for(const input of Object.keys(result.metafile.inputs)){
 const parts=input.split("/");let i=parts.lastIndexOf("node_modules");if(i<0)continue;
 const len=parts[i+1]?.startsWith("@")?3:2;
 packagePaths.add(parts.slice(0,i+len).join("/"));
}
const notices=[];
for(const pkgPath of [...packagePaths].sort()){
 const pkgDir=resolve(root,pkgPath),pkg=JSON.parse(readFileSync(resolve(pkgDir,"package.json"),"utf8"));
 if(lock.packages[pkgPath]?.version!==pkg.version)throw Error("Unpinned bundled dependency: "+pkgPath);
 const candidates=readdirSync(pkgDir).filter(n=>/^(license|licence|copying)(\.|$)/i.test(n)).sort();
 if(!candidates.length)throw Error("Missing license for "+pkg.name);
 notices.push(pkg.name+" "+pkg.version+" ("+pkg.license+")\n"+candidates.map(n=>readFileSync(resolve(pkgDir,n),"utf8").trim()).join("\n\n"));
}
const content=result.outputFiles[0].text,noticeText=notices.join("\n\n-----\n\n")+"\n";
if(process.argv.includes("--check")){
 if(readFileSync(output,"utf8")!==content||readFileSync(licenses,"utf8")!==noticeText)throw Error("Native mini-app validator changed; regenerate Jazz server bundle");
}else{writeFileSync(output,content);writeFileSync(licenses,noticeText);}
