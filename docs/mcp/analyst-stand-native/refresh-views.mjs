/** Update only our authorized QA board's four affected native Applets after
 * checking the exact board UUID. Preserve already verified receipt IDs. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
const root=process.env.VLAD_ROOT,origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,board=process.env.DIM0_268_PORTABLE_BOARD_ID;
assert.match(root,/\/dim0-vlad-native\.[a-z0-9]+$/i);
assert.match(origin,/^http:\/\/localhost:\d+$/);
const evidence=JSON.parse(await readFile(join(root,'native-evidence.json'),'utf8'));
assert.equal(evidence.board,board);
const {request}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const http=await request.newContext({baseURL:origin,storageState:join(root,'isolated-auth.json'),extraHTTPHeaders:{origin,'content-type':'application/json'}});
const prefix='/patchboard-private/api/canvas/';
try {
 const replace=async(id,source)=>{
  const g=await http.get(prefix+'entity?board_id='+board+'&entity_id='+id);
  assert.equal(g.status(),200);
  const e=await g.json();assert.equal(e.payload.style.type,'applet');assert.equal(e.payload.graphUid,board);
  if(e.payload.content.markdown===source)return;
  const p=await http.post(prefix+'patch',{data:{board_id:board,entity_id:id,expected_version:e.version,request_id:randomUUID(),field_patch:{applet_source:source}}});
  assert.equal(p.status(),200,await p.text());
  console.log('NATIVE_APPLET_UPDATED',id);
 };
 const verified=JSON.parse(await readFile(join(root,'native-runs.json'),'utf8'));
 assert.equal(verified.length,2);assert.ok(verified.every(r=>r.reports.length===5&&r.sheet_status==='updated'));
 const template=await readFile(join(root,'console.jsx'),'utf8');
 const source=template.replace('data={{"receipts":[]}}','data={'+JSON.stringify({receipts:verified.map(x=>({id:x.run_id,mode:x.mode}))})+'}');
 await replace(evidence.console,source);
 for(const n of evidence.index.filter(x=>['01','02','04','05'].includes(x.variant))){
  const manifest=JSON.parse(await readFile(join(root,'manifests','vlad-native-'+n.variant+'.json'),'utf8'));
  const node=manifest.nodes.find(x=>x.kind==='applet');assert.ok(node?.source);
  await replace(n.focus,node.source);
 }
}finally{await http.dispose();}
