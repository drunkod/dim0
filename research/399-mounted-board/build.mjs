import fs from 'node:fs/promises'
import path from 'node:path'
import {createRequire} from 'node:module'
const repo=process.env.REPO, here=import.meta.dirname, ui=repo+'/webui', req=createRequire(ui+'/package.json')
const {build}=req('esbuild')
const parent=ui+'/src/features/board/harness/chrome/style-panel/sidebar.tsx'
const anchor='  if (!kind || !representativeStyle) return null'
await build({entryPoints:[here+'/mount.tsx'],bundle:true,format:'esm',platform:'browser',outfile:process.argv[2],jsx:'automatic',tsconfig:ui+'/tsconfig.app.json',
 nodePaths:[ui+'/node_modules'],alias:{'@':ui+'/src','dim0-auth':repo+'/integrations/patchboard/apps/web/src/private-auth-client.ts'},
 plugins:[{name:'research-only-parent-slot',setup(b){
 b.onLoad({filter:/\/style-panel\/sidebar\.tsx$/},async a=>{
 if(a.path!==parent)throw Error('wrong parent');const src=await fs.readFile(parent,'utf8')
 if(src.split(anchor).length!==2)throw Error('parent selection anchor changed')
 return {loader:'tsx',resolveDir:path.dirname(parent),contents:'import { RideForSelection, supportsRide } from '+JSON.stringify(here+'/ride.tsx')+'\n'+src.replace(anchor,'  if (selection.length === 1 && selectedNodes.length === 1 && supportsRide(selectedNodes[0])) return <RideForSelection node={selectedNodes[0]} />\n'+anchor)}
 })
 // Non-research formatting and app-wide theme effects are out of scope.
 b.onResolve({filter:/^\.\/panel$|^@\/components\/theme-provider$/},a=>a.importer===parent?{path:a.path,namespace:'cosmetic'}:undefined)
 b.onLoad({filter:/.*/,namespace:'cosmetic'},a=>({contents:a.path==='./panel'?'export const StylePanel=()=>null':'export const useTheme=()=>({resolvedTheme:"light"})',loader:'js'}))
 }}]})
