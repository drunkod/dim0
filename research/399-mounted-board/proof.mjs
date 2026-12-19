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
const second=(await api(a,'boards',{title:'Other synthetic board'})).board_id,other=randomUUID()
const grant=await api(a,'invite',{board_id:second,role:'viewer'});await api(v,'join',{board_id:second,token:new URL(grant.invite_url).searchParams.get('invite')})
await api(a,'canvas/write-note',{board_id:second,id:other,note_type:'rectangle',x:10,y:15,title:'Another Loop',markdown:orig})
const issues=[],mut=[[],[]]
for (const [i,p] of [a,v].entries()){
 p.on('pageerror',err=>{issues.push(String(err));console.error('page error',String(err))})
 p.on('request',req=>{if(req.method()==='POST')mut[i].push([new URL(req.url()).pathname,req.postDataJSON(),req.headers()['x-expected-account-id']])})
 await p.goto(pageURL+'?'+new URLSearchParams({board:b}),{waitUntil:'domcontentloaded'})
 await expect(p.locator('[data-ready]')).toBeVisible()
}
const choose=(p)=>p.getByRole('application').click({position:{x:50,y:45}})
const leave=(p)=>p.getByRole('application').click({position:{x:650,y:315}})
for(const [i,p] of [a,v].entries()){
 await expect(p.locator('aside')).toHaveCount(0);await choose(p);await expect(p.locator('aside')).toHaveAttribute('data-note',n)
 await expect(p.getByRole('complementary',{name:i?'Member':'Organizer'})).toBeVisible()
 await leave(p);await expect(p.locator('aside')).toHaveCount(0);await choose(p);await expect(p.locator('aside')).toHaveAttribute('data-note',n)
}
assert.deepEqual(mut,[[],[]]);await expect(v.getByRole('button',{name:'Save',exact:true})).toHaveCount(0)
const before=await api(a,recordPath)
await v.getByRole('button',{name:'Change local layout'}).click();await expect(v.locator('[data-part]').first()).toHaveAttribute('data-part','route')
await expect(a.locator('[data-part]').first()).toHaveAttribute('data-part','details')
assert.deepEqual(await api(v,recordPath),before)
const start=await v.evaluate(()=>performance.timeOrigin)
await a.getByLabel('Meeting UTC').fill('2030-06-08T10:30:00Z')
assert.deepEqual(mut,[[],[]]);await a.getByRole('button',{name:'Save',exact:true}).click()
for(const p of [a,v]){await expect(p.locator('aside')).toHaveAttribute('data-version','2');await expect(p.locator('[data-part=details]')).toHaveText('2030-06-08T10:30:00Z · Demo Gate')}
assert.equal(await v.evaluate(()=>performance.timeOrigin),start)
for(const [i,p] of [a,v].entries()){await leave(p);await choose(p);await expect(p.locator('aside')).toHaveAttribute('data-note',n);await expect(p.locator('[data-part]').first()).toHaveAttribute('data-part',i?'route':'details')}
await v.reload({waitUntil:'domcontentloaded'});await expect(v.locator('[data-ready]')).toBeVisible();await choose(v);await expect(v.locator('[data-part]').first()).toHaveAttribute('data-part','route')
const after=await api(v,recordPath);assert.equal(after.id,n);assert.equal(after.version,2);assert.equal(after.payload.content.markdown,next)
assert.deepEqual(mut.map(items=>items.map(([path])=>path)),[['/patchboard-private/api/canvas/patch'],[]]);const [[,delta,account]]=mut[0];assert.equal(delta.entity_id,n);assert.equal(delta.expected_version,1);assert.equal(delta.field_patch.content_markdown,next);assert.ok(account);assert.equal(after.updatedBy,account)
await v.goto(pageURL+'?'+new URLSearchParams({board:second}),{waitUntil:'domcontentloaded'});await expect(v.locator('[data-ready]')).toBeVisible();await choose(v)
await expect(v.locator('aside')).toHaveAttribute('data-note',other);await expect(v.locator('[data-part]').first()).toHaveAttribute('data-part','details')
await v.goto(pageURL+'?'+new URLSearchParams({board:b}),{waitUntil:'domcontentloaded'});await expect(v.locator('[data-ready]')).toBeVisible();await choose(v)
await expect(v.locator('[data-part]').first()).toHaveAttribute('data-part','route');assert.equal(mut[1].length,0)
assert.deepEqual(issues,[])
console.log(JSON.stringify({base:'8105f4fe0f640b93dfc1215a1a386b18d133e877',chromium:unit.version(),board:b,note:n,owner:account,canonicalVersion:after.version,mutations:[1,0],selectedVia:'pointerdown/pointerup on @canvas-harness/react Canvas',parent:'StyleSidebar',reselectedBeforeAndAfterSave:true,memberEpochChanged:false,memberAfterReload:'route',ownerOrder:'details',sameViewerOtherBoard:'details',returnedToFirstBoard:'route',uncaught:issues.length}))
}finally{await two.close();await unit.close()}
