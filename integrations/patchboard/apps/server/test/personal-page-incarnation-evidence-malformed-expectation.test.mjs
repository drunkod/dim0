import assert from 'node:assert/strict';
import test from 'node:test';
import {observePageIncarnationEvidenceRows as observe} from '../src/community-view/personal-page-incarnation-evidence-reader.ts';
const base={authorityStoreId:'synthetic-store',boardId:'11111111-1111-4111-8111-111111111111',pageId:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',configEntityId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',incarnationId:'22222222-2222-4222-8222-222222222222',lifetimeId:'33333333-3333-4333-8333-333333333333',locator:{kind:'known',layerId:null},version:7,provenanceVersion:11,provenanceStatus:'verified'};
const {locator,...fields}=base;
const row={...fields,id:'44444444-4444-4444-8444-444444444444',locatorKind:'root',layerId:null,status:'active'};
test('malformed expectations are unconfirmed before either row count',()=>{
const variants=[null,undefined,1,'bad',{}, {...base,locator:undefined},{...base,locator:null},{...base,locator:'root'},{...base,locator:{kind:'known'}},{...base,locator:{kind:'unknown'}}];
for(const exact of variants) for(const rows of [[],[row,{...row,id:'55555555-5555-4555-8555-555555555555',status:'retired'}]]) assert.deepEqual(observe(exact,rows),{kind:'unconfirmed',locator:{kind:'unknown'}});
assert.deepEqual(observe(base,[]),{kind:'missing',locator:{kind:'unknown'}});
assert.equal(observe(base,[row]).kind,'observed_candidate');
console.log('MALFORMED_EXPECTATION_ROW_BOUNDARY_PASS', variants.length*2,'negative assertions 2 valid controls');
});
