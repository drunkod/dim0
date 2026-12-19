import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publish,readPreset,bind} from './preset.mjs';
test('template round-trip: fixed component keys; no data or bindings',()=>{
 const v1=publish(1),v2=publish(2);assert.notEqual(v1,v2);
 assert.deepEqual(JSON.parse(v1),{format:'dim0.ride-view',schema:1,revision:1,slot:'selected-ride',blocks:['meeting','route'],density:'comfortable'});
 for(const bytes of [v1,v2])assert.deepEqual(readPreset(bytes),JSON.parse(bytes));
});
test('unknown content, grants, slots or in-place revision replacement are rejected before I/O',async()=>{
 const obj=JSON.parse(publish(1));let reads=0;
 for(const add of [{board:'fixture'},{event:'fixture'},{person:'fixture'},{role:'owner'},{grants:[]},{body:'sample'},{schema:2},{revision:3},{slot:'other'},{blocks:['meeting','extra']},{density:'compact'}])
  await assert.rejects(bind(JSON.stringify({...obj,...add}),{},async()=>{reads++}),/unsupported portable preset/);
 assert.equal(reads,0);
});
test('malformed second-board binding fails instead of falling back to source',async()=>{
 await assert.rejects(bind(publish(1),{board:'target',account:'local',selected:'target-selected'},async()=>({board_id:'target',role:'viewer',entities:[]})),/No matching/);
});
