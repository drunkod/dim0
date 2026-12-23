import assert from "node:assert/strict";
import test from "node:test";
import { presentPageFirstCreateReadback } from "../src/community-view/personal-page-first-create-readback.ts";

test("verified different current Page exposes only the historical receipt and different marker",()=>{
  const receipt={
    receiptId:"5746a145-e1f2-4ee7-aef2-7cb68541ebef",
    pageId:"e22b74a2e3c04b8eb445fdd200b58a25",
    bornLifetimeId:"57cac45b-3842-4e16-a1c3-da130ec48660",
  };
  // A reader may know the replacement tuple; it is not part of this DTO.
  const current={
    kind:"different",
    pageId:"4eb4a3aa92be4be1ab684c4e29a663c4",
    lifetimeId:"b76329c9-ecd2-4561-ad4f-2edd637ec836",
  };
  const presented=presentPageFirstCreateReadback({kind:"historical_commit",receipt,current});
  assert.deepEqual(presented,{
    kind:"historical_commit",...receipt,current:{kind:"different"},settlesPendingCommand:false,
  });
});
