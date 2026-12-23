import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrdinaryPageRecorder } from './ordinary-page-recorder.mjs'

const binding = {actor:'A',accountId:'actor_a',boardId:'board_alias',noteId:'note_alias',layerId:null,
  lifetimeId:'lifetime_alias',membershipEpoch:'epoch_alias'}
const activate = r => r.record({kind:'activate',generation:1,binding})
const start = (r,id) => r.record({kind:'start',id,generation:1,binding})
const response = (r,id,ok=true) => r.record({kind:'response',id,ok})
const finish = (r,id) => r.record({kind:'finish',id})
const commit = (r,id) => r.record({kind:'commit',id})
const apply = (r,id) => r.record({kind:'apply',id,generation:1,binding,version:1,
  projectionFingerprint:'abcdef0123456789abcdef0123456789'})

test('current observed successful response and commit permit one apply',()=>{
 const r=createOrdinaryPageRecorder();activate(r);start(r,'a');response(r,'a');finish(r,'a');commit(r,'a');apply(r,'a')
 assert.throws(()=>apply(r,'a'),/invalid projection apply evidence/)
 assert.equal(r.seal().projections,1)
})
test('same-context activation invalidates a finished old request before commit',()=>{
 const r=createOrdinaryPageRecorder();activate(r);start(r,'a');response(r,'a');finish(r,'a');activate(r)
 assert.throws(()=>commit(r,'a'),/invalid personal projection commit/)
 assert.throws(()=>apply(r,'a'),/invalid projection apply evidence/)
 assert.equal(r.seal().validated,true)
})
test('committed old request cannot apply after same-context reentry',()=>{
 const r=createOrdinaryPageRecorder();activate(r);start(r,'a');response(r,'a');finish(r,'a');commit(r,'a')
 r.record({kind:'deactivate'});activate(r)
 assert.throws(()=>apply(r,'a'),/invalid projection apply evidence/)
 start(r,'b');response(r,'b');finish(r,'b');commit(r,'b');apply(r,'b')
 assert.equal(r.seal().projections,1)
})
test('unknown, cancelled, failed and uncommitted observations cannot apply',()=>{
 const r=createOrdinaryPageRecorder();activate(r)
 assert.throws(()=>apply(r,'unknown'),/invalid projection apply evidence/)
 start(r,'cancelled');r.record({kind:'abort',id:'cancelled'});finish(r,'cancelled')
 assert.throws(()=>apply(r,'cancelled'),/invalid projection apply evidence/)
 start(r,'failed');response(r,'failed',false);finish(r,'failed')
 assert.throws(()=>apply(r,'failed'),/invalid projection apply evidence/)
 start(r,'uncommitted');response(r,'uncommitted');finish(r,'uncommitted')
 assert.throws(()=>apply(r,'uncommitted'),/invalid projection apply evidence/)
 assert.equal(r.seal().validated,true)
})
