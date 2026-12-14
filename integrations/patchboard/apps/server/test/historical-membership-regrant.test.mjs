import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {checkAccess,CanvasPermissionDenied} from "../src/canvas-entity-service.ts";
import {planHistoricalBoardMemberships,verifyHistoricalMembershipReview} from "../src/historical-membership-preflight.ts";

process.env.JAZZ_APP_DIR=fileURLToPath(new URL("../../../packages/jazz-schema",import.meta.url));
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const boardId=id(7),viewer=id(3),oldGrant=id(13),newGrant=id(14);
const users=[1,2,3].map(n=>({id:n,uid:"synthetic-"+n}));
const slice={
  graph:{id:7,uid:boardId.replaceAll("-",""),visibility:"private",readonly:false,deleted_at:null},
  users,
  graph_user:["owner","member","viewer"].map((role,i)=>({
    id:101+i,graph_id:7,user_id:i+1,role,created_at:"2020-03-0"+(i+1)+"T12:00:00Z",
  })),
  mapping:users.map(u=>({sourceUserId:u.id,sourceUserUid:u.uid,targetAccountId:id(u.id)})),
};
const bytes=Buffer.from(JSON.stringify(slice));
// Independently calculated from v1 fixture projections, not from the verifier under test.
const exportDigest="18a7ff0218da9a910c19dfa1934c1c85542192a2ff3595d2f22755a82915bec2";
const emptyHash="323b0478f853af6c56fec62660e84238be057133c032366b65489b020facfd5c";
const beforeHash="8b0993c84917f7a57b31f6c5c47845f1f61b8ed82c67fb33f86aabd4bde7b43e";
const afterHash="1dd146ace7777a994737a2f6dd0681bf29888624dac6dfa1107832f9099605cd";
const review=reviewedPlanHash=>({version:1,boardId,exportDigest,reviewedPlanHash});

// Only synthetic fixture setup writes. The operator CLI never sees the Jazz store.
test("#110: identical account, role and roleVersion do not revive a stale membership review",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-110-regrant-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path:join(path,"store")}),authenticate:()=>null}).ready();
  let s;
  try{
    const input=join(path,"slice.json"),approval=join(path,"review.json");
    assert.equal(createHash("sha256").update(bytes).digest("hex"),exportDigest);
    await writeFile(input,bytes);
    const script=fileURLToPath(new URL("../scripts/historical-membership-check.mjs",import.meta.url));
    const cli=(...args)=>{
      const result=spawnSync(process.execPath,["--import","tsx",script,...args],{encoding:"utf8",timeout:20000});
      assert.equal(result.status,0,result.stderr);
      return JSON.parse(result.stdout);
    };
    const preview=cli("plan",input);
    assert.deepEqual(preview.counts,{owner:1,editor:1,viewer:1});
    assert.equal(preview.exportDigest,exportDigest);
    assert.equal(preview.planHash,emptyHash);
    const emptyReview=review(emptyHash);
    await writeFile(approval,JSON.stringify(emptyReview));

    s=await open();
    const commit=op=>op.wait({tier:"global"});
    const read=async fn=>(await s.db.serializableTransaction(fn)).value;
    const plan=()=>read(tx=>planHistoricalBoardMemberships(tx,slice));
    const verify=r=>read(tx=>verifyHistoricalMembershipReview(tx,bytes,r));
    const snapshot=()=>read(async tx=>Promise.all([app.boards,app.boardMembers,app.boardDeletionReceipts]
      .map(async table=>(await tx.all(table)).sort((a,b)=>a.id.localeCompare(b.id)))));
    const grant=key=>commit(s.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer",roleVersion:1},{id:key}));
    await commit(s.db.insert(app.boards,{title:"Synthetic",ownerId:id(1)},{id:boardId}));
    await commit(s.db.insert(app.boardMembers,{boardId,userId:id(2),role:"editor",roleVersion:1},{id:id(12)}));
    await grant(oldGrant);
    const initial=await plan();
    assert.equal(initial.planHash,beforeHash);
    const prior=review(beforeHash);
    assert.deepEqual((await verify(prior)).plan,initial);
    assert.equal(initial.members[2].targetMembershipId,oldGrant);
    await commit(s.db.delete(app.boardMembers,oldGrant));
    await assert.rejects(checkAccess(s.db,boardId,viewer,false),CanvasPermissionDenied);
    await grant(newGrant);
    const reissued=await snapshot();
    await s.close();
    s=await open();
    await checkAccess(s.db,boardId,viewer,false);
    await assert.rejects(checkAccess(s.db,boardId,viewer,true),CanvasPermissionDenied);

    const now=await plan();
    const expected=structuredClone(initial);
    expected.members[2].targetMembershipId=newGrant;
    assert.equal(now.planHash,afterHash);
    assert.deepEqual(now,{...expected,planHash:now.planHash}); // No other identity, role or provenance changed.
    assert.deepEqual(cli("verify",input,approval),{...preview,mode:"verify",target:"synthetic-empty",applied:false});
    for(const stale of [prior,emptyReview])await assert.rejects(verify(stale),{code:"PLAN_CHANGED"});
    assert.deepEqual((await verify(review(afterHash))).plan,now);
    assert.deepEqual(await snapshot(),reissued);
    console.log("SYNTHETIC_110", JSON.stringify({exportDigest,empty:preview.planHash,before:initial.planHash,after:now.planHash}));
  }finally{await s?.close();await rm(path,{recursive:true,force:true});}
});
