import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {randomUUID} from 'node:crypto';
const {chromium,expect}=await import(pathToFileURL(process.env.REPO+'/webui/node_modules/@playwright/test/index.mjs'));
const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN, pageURL=origin+process.env.QA_PAGE;
assert.equal(new URL(origin).hostname,'localhost');
const unit=await chromium.launch({executablePath:process.env.QA_CHROME,headless:true}),two=await chromium.launch({executablePath:process.env.QA_CHROME,headless:true});
async function actor(browser){const ctx=await browser.newContext(),p=await ctx.newPage(),c=await ctx.newCDPSession(p);
 await c.send('WebAuthn.enable');await c.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 await p.goto(pageURL);await p.getByRole('button',{name:'Register synthetic user'}).click();await expect(p.locator('#register')).toHaveText('Registered',{timeout:15000});return p}
const api=(p,path,data)=>p.evaluate(async ({path,data})=>{const r=await fetch('/patchboard-private/api/'+path,data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{});if(!r.ok)throw Error(path.split('?')[0]+': HTTP '+r.status);return r.json()}, {path,data});
try{
const a=await actor(unit),v=await actor(two),{board_id:b}=await api(a,'boards',{title:'Synthetic #399'});const n=randomUUID();
const orig='Meeting (UTC): 2030-06-08T10:00:00Z\n\nMeet: Demo Gate\n\nRoute: Loop A',next=orig.replace('10:00','10:30');
const inv=await api(a,'invite',{board_id:b,role:'viewer'});await api(v,'join',{board_id:b,token:new URL(inv.invite_url).searchParams.get('invite')});
const seeded=await api(a,'canvas/write-note',{board_id:b,id:n,note_type:'rectangle',x:10,y:15,title:'Practice Loop',markdown:orig});assert.equal(seeded.id,n);assert.equal(seeded.version,1);
const recordPath='canvas/entity?'+new URLSearchParams({board_id:b,entity_id:n});
let writes=[[],[]],streams=[[],[]],nav=0;v.on('framenavigated',f=>{if(f===v.mainFrame())nav++});
for(let i=0;i<2;i++){let p=[a,v][i];p.on('request',req=>{if(req.method()!=='GET')writes[i].push([new URL(req.url()).pathname,req.postDataJSON()])});p.on('response',resp=>{if(new URL(resp.url()).pathname.endsWith('/stream'))streams[i].push([resp.status(),resp.headers()['content-type']])});await p.goto(pageURL+'?'+new URLSearchParams({board:b,note:n}),{waitUntil:'domcontentloaded'});await expect(p.locator('main')).toHaveAttribute('data-version','1',{timeout:15000});assert.equal(await p.locator('main').getAttribute('data-note'),n)}
await expect(a.locator('main')).toHaveAttribute('data-role','owner');await expect(v.locator('main')).toHaveAttribute('data-role','viewer');
assert.equal(await v.getByRole('button',{name:'Save',exact:true}).count(),0);
for(let p of [a,v]){await p.getByRole('button',{name:'Board',exact:true}).click();assert.equal(await p.locator('#body').textContent(),orig);await p.getByRole('button',{name:p===a?'Organizer':'Member',exact:true}).click()}
assert.deepEqual(writes,[[],[]]);const epoch=await v.evaluate(()=>performance.timeOrigin),navBefore=nav;
await a.locator('#meeting').fill('2030-06-08T10:30:00Z');assert.deepEqual(writes,[[],[]]);
await a.getByRole('button',{name:'Save',exact:true}).click();await expect(a.locator('main')).toHaveAttribute('data-receipt',/.+/);await expect(v.locator('#details')).toHaveText('2030-06-08T10:30:00Z · Demo Gate',{timeout:15000});assert.equal(nav,navBefore);assert.equal(epoch,await v.evaluate(()=>performance.timeOrigin));
const before=await api(v,recordPath);assert.equal(before.id,n);assert.equal(before.version,2);assert.equal(before.payload.content.markdown,next);
await v.getByRole('button',{name:'Toggle layout'}).click();await expect(v.locator('main section').first()).toHaveAttribute('id','route');await expect(a.locator('main section').first()).toHaveAttribute('id','details');assert.equal(await a.locator('main').getAttribute('data-layout'),'details-first');
for(let p of [a,v]){await p.getByRole('button',{name:'Board',exact:true}).click();assert.equal(await p.locator('#body').textContent(),next);assert.equal(await p.locator('main').getAttribute('data-note'),n);await p.getByRole('button',{name:p===a?'Organizer':'Member',exact:true}).click()}
assert.deepEqual(await api(a,recordPath),before);assert.deepEqual(await api(v,recordPath),before);assert.equal(streams[0].length,1);assert.equal(streams[1].length,1);
let framesBeforeReload=[...streams[1]];
await v.reload({waitUntil:'domcontentloaded'});await expect(v.locator('main section').first()).toHaveAttribute('id','route',{timeout:15000});await expect(v.locator('main')).toHaveAttribute('data-version','2');assert.deepEqual(await api(v,recordPath),before);
const snap=await api(a,'canvas?board_id='+b);assert.equal(snap.entities.length,1);assert.equal(snap.entities[0].id,n);
assert.deepEqual(writes.map(r=>r.map(([path])=>path)),[['/patchboard-private/api/canvas/patch'],[]]);const patch=writes[0][0][1];assert.equal(patch.expected_version,1);assert.equal(patch.field_patch.content_markdown,next);
for(let arr of streams){assert.ok(arr.every(([s,c])=>s===200&&c.startsWith('text/event-stream')))}
console.log(JSON.stringify({base:'8105f4fe0f640b93dfc1215a1a386b18d133e877',chromium:unit.version(),boardId:b,noteId:n,receipt:await a.locator('main').getAttribute('data-receipt'),views:['Board','Organizer','Member'],memberLive:'SSE',memberNavigationDelta:0,memberEpochChanged:false,memberSseBeforeReload:framesBeforeReload,ownerWriteCount:writes[0].length,memberWriteCount:0,versions:[1,2],noteCount:snap.entities.length,ownerFirst:'details',memberFirstAfterToggleAndReload:'route'}));
}finally{await two.close();await unit.close()}
