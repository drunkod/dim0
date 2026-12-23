import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrdinaryPageRecorder } from './ordinary-page-recorder.mjs'
const digest = 'abcdef0123456789abcdef0123456789'
const binding = {actor:'A',accountId:'actor_a',boardId:'board_alias',noteId:'note_alias',layerId:null,
  lifetimeId:'lifetime_alias',membershipEpoch:'epoch_alias'}
const activate = (r,g=1,b=binding) => r.record({kind:'activate',generation:g,binding:b})
const req = (r,id='req_a',g=1,b=binding) => r.record({kind:'start',id,generation:g,binding:b})
const outcome = (r,id='req_a') => {r.record({kind:'response',id,ok:true});r.record({kind:'finish',id})}
const apply = (r,g=1,b=binding,version=2,id='req_a') => r.record({kind:'apply',id,generation:g,binding:b,version,projectionFingerprint:digest})
test('passive successful activation/request/confirmed apply, summary only',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);outcome(r);r.record({kind:'commit',id:'req_a'});apply(r);
 assert.deepEqual(r.seal(),{validated:true,requests:5,projections:1});
 assert.throws(()=>r.record({kind:'visibility',visible:false}),/sealed/)
})
test('hidden pending request requires observed abort',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);r.record({kind:'visibility',visible:false});
 assert.throws(()=>r.seal(),/missing observed abort/)
})
test('aborted hidden request and new generation are valid',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);r.record({kind:'visibility',visible:false});
 r.record({kind:'abort',id:'req_a'});r.record({kind:'visibility',visible:true});activate(r,2);
 req(r,'req_b',2);outcome(r,'req_b');r.record({kind:'commit',id:'req_b'});apply(r,2,binding,2,'req_b');
 assert.equal(r.seal().validated,true)
})
test('stale response cannot commit after hide',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);r.record({kind:'visibility',visible:false});
 r.record({kind:'abort',id:'req_a'});r.record({kind:'response',id:'req_a',ok:true});
 assert.throws(()=>{r.record({kind:'visibility',visible:true});activate(r,2);r.record({kind:'commit',id:'req_a'});r.seal()},/invalid personal projection commit/)
})
test('version regression rejected by reused pure validator',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);outcome(r);r.record({kind:'commit',id:'req_a'});apply(r,1,binding,4);
 req(r,'req_b');outcome(r,'req_b');r.record({kind:'commit',id:'req_b'});apply(r,1,binding,3,'req_b');
 assert.throws(()=>r.seal(),/version regressed/)
})
test('same version divergent normalized digest rejected',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);outcome(r);r.record({kind:'commit',id:'req_a'});apply(r);
 req(r,'req_b');outcome(r,'req_b');r.record({kind:'commit',id:'req_b'});
 r.record({kind:'apply',id:'req_b',generation:1,binding,version:2,projectionFingerprint:'11111111111111111111111111111111'});
 assert.throws(()=>r.seal(),/same-version projection diverged/)
})
test('rejects credentials, raw identifiers, raw personal content and unexpected payloads',()=>{
 const r=createOrdinaryPageRecorder();
 assert.throws(()=>r.record({kind:'activate',generation:1,binding:{...binding,token:'secret'}}),/sensitive/)
 assert.throws(()=>r.record({kind:'activate',generation:1,binding:{...binding,accountId:'person@example.com'}}),/alias/)
 assert.throws(()=>r.record({kind:'activate',generation:1,binding:{...binding,actor:'real-user'}}),/actor/)
 activate(r);req(r);outcome(r);r.record({kind:'commit',id:'req_a'});
 assert.throws(()=>r.record({kind:'apply',id:'req_a',generation:1,binding,version:1,projectionFingerprint:'my private rule'}),/digest/)
 assert.throws(()=>r.record({kind:'response',id:'fake',ok:true,cookie:'abc'}),/sensitive/)
 assert.throws(()=>r.record({kind:'start',id:'https://example.com',generation:1,binding}),/alias/)
})
test('rejects unobserved, duplicated and overlapping requests',()=>{
 const r=createOrdinaryPageRecorder();activate(r);
 assert.throws(()=>r.record({kind:'abort',id:'absent'}),/unknown/)
 req(r);req(r,'req_b');assert.throws(()=>r.seal(),/overlapping request/)
})
test('bounded memory and one-shot seal',()=>{
 const r=createOrdinaryPageRecorder({maxEvents:2});activate(r);
 assert.throws(()=>req(r),/cap/)
 assert.equal(r.seal().validated,true);
 assert.throws(()=>r.seal(),/sealed/)
})

test('deactivation invalidates a finished response even after the same binding is reactivated',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);outcome(r)
 r.record({kind:'deactivate'});activate(r)
 assert.throws(()=>r.record({kind:'commit',id:'req_a'}),/invalid personal projection commit/)
 assert.equal(r.seal().validated,true)
})
test('deactivation of a pending request requires actual abort evidence',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);r.record({kind:'deactivate'})
 r.record({kind:'response',id:'req_a',ok:true});r.record({kind:'finish',id:'req_a'})
 assert.throws(()=>r.seal(),/missing observed abort/)
})
test('observed abort and finish release pending requests without erasing terminal records',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);r.record({kind:'deactivate'})
 r.record({kind:'abort',id:'req_a'});r.record({kind:'finish',id:'req_a'});activate(r,2)
 req(r,'req_b',2);outcome(r,'req_b');r.record({kind:'commit',id:'req_b'});apply(r,2,binding,2,'req_b')
 assert.equal(r.seal().validated,true)
})
test('seal rejects an unfinished visible request even with an observed response',()=>{
 const r=createOrdinaryPageRecorder();activate(r);req(r);r.record({kind:'response',id:'req_a',ok:true})
 assert.throws(()=>r.seal(),/unfinished request lifecycle/)
})

