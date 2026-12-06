// Bundle the original DOM-free mini-app validator with its pinned frontend
// transpiler. No source is evaluated. Keep the included licenses beside it.
import {build} from "esbuild"
import {readFileSync,writeFileSync,readdirSync} from "node:fs"
import {fileURLToPath} from "node:url"
import {dirname,resolve,sep} from "node:path"
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..")
const outputDir=resolve(root,"../integrations/patchboard/apps/server/src/generated")
const result=await build({
  absWorkingDir:root,
  stdin:{contents:'export { validateMiniAppSource } from "./src/features/mini-app/validate.ts"',resolveDir:root,sourcefile:"jazz-mini-app-validator-entry.ts",loader:"ts"},
  tsconfig:"tsconfig.app.json",bundle:true,write:false,format:"esm",platform:"node",target:"es2022",
  preserveSymlinks:true,minify:true,metafile:true,legalComments:"inline",
  banner:{js:'// Generated from webui/src/features/mini-app/validate.ts and pinned npm dependencies. See mini-app-validator.LICENSES.txt.\nimport {createRequire as __validatorRequire} from "node:module"; const require=__validatorRequire(import.meta.url);'},
})
const licenses=new Map()
for(const path of Object.keys(result.metafile.inputs)){
  const parts=resolve(root,path).split(sep)
  const i=parts.lastIndexOf("node_modules")
  if(i<0)continue
  const nameLength=parts[i+1].startsWith("@")?2:1
  const dir=parts.slice(0,i+1+nameLength).join(sep)
  const p=JSON.parse(readFileSync(resolve(dir,"package.json"),"utf8"))
  const key=p.name+"@"+p.version
  if(licenses.has(key))continue
  const files=readdirSync(dir).filter(name=>/^licen[cs]e(?:[.-].*)?$/i.test(name)).sort()
  if(!files.length)throw Error("Missing bundled package license: "+key)
  licenses.set(key,files.map(name=>name+"\n"+readFileSync(resolve(dir,name),"utf8").replace(/\r\n/g,"\n")).join("\n\n"))
}
const notice="Third-party license notices for the bundled native mini-app syntax validator.\n\n"+
  [...licenses].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([name,value])=>name+"\n"+value.trimEnd()).join("\n\n")+"\n"
for(const [file,source] of [["mini-app-validator.mjs",result.outputFiles[0].text],["mini-app-validator.LICENSES.txt",notice]]){
  const path=resolve(outputDir,file)
  if(process.argv.includes("--check")){
    if(readFileSync(path,"utf8")!==source)throw Error("Native mini-app validator changed; regenerate "+file)
  }else writeFileSync(path,source)
}
