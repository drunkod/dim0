/** Ask the isolated server to refresh its single complete snapshot. No client-supplied receipt data. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
const root=process.env.VLAD_ROOT, origin=process.env.PATCHBOARD_PRIVATE_ORIGIN, board=process.env.DIM0_268_PORTABLE_BOARD_ID;
assert.match(root,/\/dim0-vlad-native\.[a-z0-9]+$/i);
assert.match(origin,/^http:\/\/localhost:\d+$/);
const evidence=JSON.parse(await readFile(join(root,'native-evidence.json'),'utf8'));
assert.equal(evidence.board,board);assert.equal(evidence.private,true);
assert.equal(evidence.catalogue.startsWith(origin+'/boards/'+board+'/sheets/'),true);
const {request}=createRequire(join(process.env.VLAD_REPO,'webui','package.json'))('@playwright/test');
const client=await request.newContext({baseURL:origin,storageState:join(root,'isolated-auth.json'),extraHTTPHeaders:{origin,'content-type':'application/json'}});
const p='/patchboard-private/api/';
try{
 const me=await client.get(p+'me');assert.equal(me.status(),200);
 const account=(await me.json()).accountId;assert.ok(account);
 const params=new URLSearchParams({board_id:board,expected_account_id:account});
 const q=await client.post(p+'assistant-code/reconcile?'+params,{data:{},maxRedirects:0});
 assert.equal(q.status(),200,'Server did not confirm the entire publication: '+q.status());
 const result=await q.json();
 assert.equal(result.verifiedTargets,13);
 assert.ok(result.receipts.length===1||result.receipts.length===2);
 for(const key of ['mode','id','generation'])assert.equal(new Set(result.receipts.map(x=>x[key])).size,result.receipts.length);
 console.log('SINGLE_SNAPSHOT_RECONCILED',JSON.stringify(result));
}finally{await client.dispose()}
