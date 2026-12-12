/** Validate one exact set of native analyst templates; no credentials or data. */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
const root=resolve(process.argv[2]||'.');
const validator=resolve(process.env.DIM0_APPLET_VALIDATOR||'integrations/patchboard/apps/server/src/generated/applet-validator.mjs');
const {validateApplet}=await import(pathToFileURL(validator).href);
const all=readdirSync(root).filter(x=>/^vlad-native-\d\d\.json$/.test(x)).sort();
assert.deepEqual(all,Array.from({length:24},(_,i)=>'vlad-native-'+String(i+1).padStart(2,'0')+'.json'));
const shared=new Set(['@console','@receipt','@run','@sources']);
const analyzed=[];
function validateSource(source,id){
 assert.equal(typeof source,'string',id);
 const answer=validateApplet(source);
 assert.equal(answer.ok,true,id+': '+JSON.stringify(answer));
 assert.ok(!/<(?:iframe|script)\b|dangerouslySetInnerHTML|javascript:/i.test(source),id+' embeds unsupported active content');
}
for(const file of all){
 const raw=readFileSync(join(root,file),'utf8'), m=JSON.parse(raw);
 const digest=createHash('sha256').update(raw).digest('hex');
 assert.equal(file,'vlad-native-'+m.id+'.json');
 assert.ok(m.title.trim()&&m.description.trim());
 const local=new Map(m.nodes.map(n=>[n.key,n]));assert.equal(local.size,m.nodes.length);
 const kinds=new Set();
 const handles=new Set();
 for(const item of m.nodes){
  assert.ok(typeof item.key==='string' && item.key && !shared.has(item.key),file);
  assert.ok(['folder','note','sheet','applet'].includes(item.kind),file+' '+item.key);
  kinds.add(item.kind);
  assert.ok(Number.isFinite(item.x)&&Number.isFinite(item.y),file+' '+item.key);
  if(item.parent)assert.equal(local.get(item.parent)?.kind,'folder',file+' '+item.key+' parent');
  if(item.kind==='applet'){
   validateSource(item.source,m.id+': '+item.key);
   const dangerous=item.source.split('\n').filter(l=>/\.map\((?:\([a-zA-Z_$, ]+\)|[a-zA-Z_$]+)\s*=>\s*<(?:Button|button)[^>]*onClick\s*=/.test(l));
   assert.equal(dangerous.length,0,m.id+' event callback uses an inaccessible rendered-list scope');
   handles.add(item.key);
  }
 }
 const pair=new Set();
 for(const l of m.links){
  for(const end of [l.from,l.to])assert.ok(local.has(end)||shared.has(end),file+' '+end);
  assert.notEqual(l.from,l.to,file);
  const key=JSON.stringify([l.from,l.to,l.label||'']);assert.ok(!pair.has(key),file+' duplicate edge');
  pair.add(key);
 }
 assert.ok(kinds.has('applet')&&kinds.has('note')&&m.links.length>0,file);
 analyzed.push({id:m.id,title:m.title,nodes:m.nodes.length,links:m.links.length,applets:[...handles],sha256:digest});
}
validateSource(readFileSync(join(root,'console.jsx'),'utf8'),'shared console');
console.log(JSON.stringify(analyzed,null,2));
