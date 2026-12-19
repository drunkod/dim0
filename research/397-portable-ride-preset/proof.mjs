import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {publish} from './preset.mjs';
const {chromium,expect}=await import(pathToFileURL(process.env.REPO+'/webui/node_modules/@playwright/test/index.mjs'));
const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN, pageURL=origin+process.env.QA_PAGE;
assert.equal(new URL(origin).hostname,'localhost');
const unit=await chromium.launch({executablePath:process.env.QA_CHROME,headless:true});
const errors=[];const changes=[];const reads=[];
async function actor(){const ctx=await unit.newContext(),p=await ctx.newPage(),c=await ctx.newCDPSession(p);
 p.on('pageerror',err=>errors.push(String(err)));
 await c.send('WebAuthn.enable');await c.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await p.goto(pageURL);await p.locator('#reg').click();await expect(p.locator('#reg')).toHaveText('Registered',{timeout:15000});return p;}
const api=(p,path,data)=>p.evaluate(async ({path,data})=>{const r=await fetch('/patchboard-private/api/'+path,data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{});if(!r.ok)throw Error(path.split('?')[0]+': HTTP '+r.status);return r.json()}, {path,data});
async function provision(owner,tag){
 const b=(await api(owner,'boards',{title:'Community '+tag})).board_id, n=randomUUID();
 const body='Meeting (UTC): 2030-06-08T10:00:00Z\n\nMeet: '+tag+' gate\n\nRoute: '+tag+' path';
 await api(owner,'canvas/write-note',{board_id:b,id:n,note_type:'rectangle',x:10,y:15,title:tag+' ride',markdown:body});
 return {board:b,selected:n,tag};
}
const record=(p,target)=>api(p,'canvas/entity?'+new URLSearchParams({board_id:target.board,entity_id:target.selected}));
async function open(p,{board,selected},rev){const q=new URLSearchParams({board,selected});if(rev)q.set('revision',String(rev));await p.goto(pageURL+'?'+q);await expect(p.locator('body')).toHaveAttribute('data-ready','true');}
async function check(p,t,version,role) {
 const m=p.locator('main');
 await expect(m).toHaveAttribute('data-revision',String(version));await expect(m).toHaveAttribute('data-view',role);
 await expect(m).toHaveAttribute('data-id',t.selected);await expect(m).toHaveAttribute('data-density',version===1?'comfortable':'compact');
 await expect(m.locator('p')).toHaveCount(2);
 assert.deepEqual(await m.locator('p').evaluateAll(ps=>ps.map(n=>n.dataset.part)),version===1?['meeting','route']:['route','meeting']);
 await expect(m.locator('[data-part=meeting]')).toHaveText('2030-06-08T10:00:00Z · '+t.tag+' gate');
 await expect(m.locator('[data-part=route]')).toHaveText(t.tag+' path');
}
try{
 const owner=await actor(), viewer=await actor();
 const A=await provision(owner,'Aster'), B=await provision(owner,'Birch');
 const inv=await api(owner,'invite',{board_id:B.board,role:'viewer'});await api(viewer,'join',{board_id:B.board,token:new URL(inv.invite_url).searchParams.get('invite')});
 const initial=await Promise.all([record(owner,A),record(owner,B)]);
 for(const p of [owner,viewer]){p.on('request',req=>{const u=new URL(req.url());if(u.origin!==origin)throw Error('Unexpected non-loopback request');
  if(!['GET','HEAD'].includes(req.method()))changes.push([req.method(),u.pathname]);
  if(u.pathname==='/patchboard-private/api/canvas')reads.push([p===owner?'owner':'viewer',u.searchParams.get('board_id'),!!req.headers()['x-expected-account-id']]);});}
 await open(owner,A,1);await check(owner,A,1,'Organizer');
 const portable=await owner.locator('#template').inputValue();assert.equal(portable,publish(1));
 await open(viewer,B);await expect(viewer.locator('main p')).toHaveCount(0);
 await viewer.locator('#template').fill(portable);await viewer.locator('#import').click();await check(viewer,B,1,'Member');
 await open(owner,A);await owner.locator('#template').fill(publish(2));await owner.locator('#import').click();await check(owner,A,2,'Organizer');
 // v2 published/imported independently on A; reload of target B restores the old revision.
 await viewer.reload();await check(viewer,B,1,'Member');
 assert.equal(await viewer.locator('#template').inputValue(),portable);
 const after=await Promise.all([record(owner,A),record(owner,B)]);assert.deepEqual(after,initial);
 assert.deepEqual(reads,[['owner',A.board,true],['viewer',B.board,true],['owner',A.board,true],['owner',A.board,true],['viewer',B.board,true]]);
 assert.deepEqual(changes,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({base:'8105f4fe0f640b93dfc1215a1a386b18d133e877',chromium:unit.version(),scenario:'data-free v1 A -> B; A opts into v2; B reloads pinned v1',source:'Aster/Organizer/route-first v2',target:'Birch/Member/meeting-first v1',template:JSON.parse(portable),canonicalVersions:after.map(r=>r.version),readBoardCalls:reads.length,nonReadHttpAfterProvisioning:changes.length,pageErrors:errors.length}));
}finally{await unit.close();}
