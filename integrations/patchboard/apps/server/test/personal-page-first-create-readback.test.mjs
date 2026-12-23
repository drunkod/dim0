import assert from "node:assert/strict";
import test from "node:test";
import { presentPageFirstCreateReadback as present } from "../src/community-view/personal-page-first-create-readback.ts";

const receipt={
  receiptId:"5746a145-e1f2-4ee7-aef2-7cb68541ebef",
  pageId:"e22b74a2e3c04b8eb445fdd200b58a25",
  bornLifetimeId:"57cac45b-3842-4e16-a1c3-da130ec48660",
};
const active={kind:"matches_birth",pageId:receipt.pageId,lifetimeId:receipt.bornLifetimeId};
const historical=current=>({kind:"historical_commit",receipt,current});
const expected=current=>({kind:"historical_commit",...receipt,current,settlesPendingCommand:false});

test("matching history and current binding are separate and do not settle the earlier pending command",()=>{
  assert.deepEqual(present({...historical(active),settlesPendingCommand:true}),expected(active));
  assert.deepEqual(present(historical({kind:"different"})),expected({kind:"different"}));
  assert.deepEqual(present(historical({kind:"unverified"})),expected({kind:"unverified"}));
});

test("a contradictory or incomplete current observation cannot attach a live binding",()=>{
  const contradictory={...active,lifetimeId:"1c8b151c-7616-4606-b16b-b255125c9420"};
  assert.deepEqual(present(historical(contradictory)),expected({kind:"unverified"}));
  assert.deepEqual(present(historical({kind:"matches_birth",pageId:receipt.pageId})),expected({kind:"unverified"}));
});

test("missing or malformed historical proof is unknown, never rollback or another binding",()=>{
  const unknown={kind:"outcome_unknown",current:{kind:"unverified"},settlesPendingCommand:false};
  assert.deepEqual(present({kind:"outcome_unknown",current:active}),unknown);
  assert.deepEqual(present({...historical(active),receipt:{...receipt,receiptId:"bad"}}),unknown);
});

test("DTO emits only reviewed fields, not internal receipt or binding evidence",()=>{
  const presented=present({...historical({...active,authorityContext:"internal"}),receipt:{...receipt,actorId:"internal"}});
  assert.deepEqual(presented,expected(active));
});
