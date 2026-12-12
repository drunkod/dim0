import test from "node:test";
import assert from "node:assert/strict";
import {planHistoricalBoardMemberships} from "../src/historical-membership-preflight.ts";

const maxId=2_147_483_647;
const projection=(graphId,userId,membershipId)=>({
  graph:{id:graphId,uid:"3f5576c54e7d489389e412631f194d06",visibility:"private",readonly:false,deleted_at:null},
  users:[{id:userId,uid:"synthetic-owner"}],
  graph_user:[{id:membershipId,graph_id:graphId,user_id:userId,role:"owner",created_at:"2026-01-01T10:00:00"}],
  mapping:[{sourceUserId:userId,sourceUserUid:"synthetic-owner",targetAccountId:"37183850-e6c9-4544-a2bf-08aa7ccb810b"}],
});

test("maximum PostgreSQL source keys retain their provenance on repeat planning",async()=>{
  const input=projection(maxId,maxId,maxId);
  const empty={one:async()=>null,all:async()=>[]};
  const first=await planHistoricalBoardMemberships(empty,input);
  assert.equal(first.sourceGraphId,maxId);
  assert.equal(first.members[0].sourceUserId,maxId);
  assert.equal(first.members[0].sourceMembershipId,maxId);
  assert.deepEqual(await planHistoricalBoardMemberships(empty,structuredClone(input)),first);
});

// Even mutually consistent joins cannot make an out-of-range key a possible
// row of the original SERIAL/INT schema. Reject before reading the destination.
for(const [field,input] of [
  ["graph",projection(maxId+1,2,3)],
  ["user",projection(1,maxId+1,3)],
  ["membership",projection(1,2,maxId+1)],
]){
  test("reject an oversized historical "+field+" ID before target reads",async()=>{
    let reads=0;
    const target={one:async()=>{reads++;return null;},all:async()=>{reads++;return [];}};
    await assert.rejects(()=>planHistoricalBoardMemberships(target,input),{code:"INVALID_SOURCE"});
    assert.equal(reads,0);
  });
}
