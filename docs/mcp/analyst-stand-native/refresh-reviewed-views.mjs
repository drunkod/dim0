/** Update only the new isolated QA board; never re-seed or copy user data. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
const root=process.env.VLAD_ROOT, origin=process.env.PATCHBOARD_PRIVATE_ORIGIN, board=process.env.DIM0_268_PORTABLE_BOARD_ID;
assert.match(root,/\/dim0-vlad-native\.[a-z0-9]+$/i);
assert.match(origin,/^http:\/\/localhost:\d+$/);
const r=async x=>JSON.parse(await readFile(join(root,x),'utf8'));
const evidence=await r('native-evidence.json');assert.equal(evidence.board,board);assert.equal(evidence.private,true);
const runs=await r('native-runs.json');
assert.equal(runs.length,2);
const names=['impact.json','impact-report.html','impact-details.json','bsl-analysis.json','bsl-analysis.html'];
const receipts=runs.map(x=>{const label=x.mode;assert.ok(['Demo','Prepared'].includes(label));
 assert.ok(x.sheet_status==='updated'&&x.reports.length===5);
 const artifacts=x.reports.map((v,i)=>{assert.equal(v.name,names[i]);assert.ok(v.bytes>0&&/^[0-9a-f]{64}$/.test(v.sha256));return {fileName:v.name,receiptId:x.run_id,producer:i<3?'Статический анализ XML/BSL':'Лексический разбор BSL',bytes:v.bytes};});
 return {id:x.run_id,mode:label.toLowerCase(),label:label+' · '+x.run_id,verified:true,artifacts};});
const {request}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const client=await request.newContext({baseURL:origin,storageState:join(root,'isolated-auth.json'),extraHTTPHeaders:{origin,'content-type':'application/json'}});
const p='/patchboard-private/api/canvas/';
function hydrate(s){
 for(const marker of ['"receipts":[]','receipts:[]','verifiedReceipts:[]'])if(s.includes(marker)) {
  const key=marker.slice(0,-2);
  return s.replace(marker,key+JSON.stringify(receipts));
 }
 return s;
}
async function patch(id,kind,markdown){
 const x=await client.get(p+'entity?board_id='+board+'&entity_id='+id);assert.equal(x.status(),200);
 const entity=await x.json();assert.equal(entity.payload.graphUid,board);assert.equal(entity.payload.style.type,kind);
 if(entity.payload.content.markdown===markdown)return;
 const q=await client.post(p+'patch',{data:{board_id:board,entity_id:id,expected_version:entity.version,request_id:randomUUID(),field_patch:{[kind==='applet'?'applet_source':'content_markdown']:markdown}}});
 assert.equal(q.status(),200,await q.text());
}
try{
 await patch(evidence.console,'applet',hydrate(await readFile(join(root,'console.jsx'),'utf8')));
 const wanted=(process.env.VLAD_REFRESH_VIEWS||'01,07,08,09,18,19,22,23,24').split(',');
 for(const v of evidence.index.filter(x=>wanted.includes(x.variant))){
  const m=await r('manifests/vlad-native-'+v.variant+'.json');const n=m.nodes.find(x=>x.kind==='applet');assert.ok(n?.source);
  await patch(v.focus,'applet',hydrate(n.source));
  if(['23','24'].includes(v.variant)){
   const q=await client.get(p+'page?board_id='+board+'&parent_id='+v.folder+'&kind=node&limit=100');
   assert.equal(q.status(),200);const doc=await q.json();
   const note=m.nodes.find(x=>x.key===(v.variant==='23'?'package':'plan'));assert.equal(note.kind,'sheet');
   const surface=(doc.entities||doc.items||doc.rows).find(x=>x.payload?.label?.markdown===note.title);assert.ok(surface,note.title);
   await patch(surface.payload.id,'sheet',note.text);
  }
  console.log('REFRESHED_SCOPED_APPLET',v.variant);
 }
}finally{await client.dispose()}
