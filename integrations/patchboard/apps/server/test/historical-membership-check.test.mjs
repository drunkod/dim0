import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {planHistoricalBoardMemberships} from "../src/historical-membership-preflight.ts";

/** Exercise the operator entry point rather than reimplementing its result. */
function run(...args){
  const script=fileURLToPath(new URL("../scripts/historical-membership-check.mjs",import.meta.url));
  return spawnSync(process.execPath,["--import","tsx",script,...args],{encoding:"utf8",timeout:20000});
}

test("offline #110 slice: reviewed bytes match, drift and extra fields rejected without disclosure",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"dim0-offline-110-"));
  const file=join(dir,"slice.json"),review=join(dir,"review.json");
  const boardId="00000000-0000-4000-8000-000000000001";
  const users=["owner","member","viewer"].map((role,i)=>({id:i+1,uid:"synthetic-"+role}));
  const slice={
    graph:{id:7,uid:boardId.replaceAll("-",""),visibility:"private",readonly:false,deleted_at:null},
    users,
    graph_user:["owner","member","viewer"].map((role,i)=>({id:i+10,graph_id:7,user_id:i+1,role,created_at:"2026-01-01"})),
    mapping:users.map(user=>({sourceUserId:user.id,sourceUserUid:user.uid,targetAccountId:"00000000-0000-4000-8000-00000000001"+user.id})),
  };
  const raw=JSON.stringify(slice);
  const {planHash}=await planHistoricalBoardMemberships({one:async()=>null,all:async()=>[]},slice);
  const exportDigest=createHash("sha256").update(raw).digest("hex");
  const envelope={version:1,boardId,exportDigest,reviewedPlanHash:planHash};
  try{
    await writeFile(file,raw);
    await writeFile(review,JSON.stringify(envelope));
    for(const mode of ["plan","verify"]){
      const res=run(mode,file,...(mode==="verify"?[review]:[]));
      assert.equal(res.status,0,res.stderr);
      assert.equal(res.stderr,"");
      assert.deepEqual(JSON.parse(res.stdout),{mode,target:"synthetic-empty",applied:false,version:1,
        counts:{owner:1,editor:1,viewer:1},exportDigest,planHash});
    }
    const reject=(result,code)=>{
      assert.equal(result.status,1);
      assert.equal(result.stdout,"");
      assert.equal(result.stderr.trim(),code);
    };
    await writeFile(file,raw+" ");
    reject(run("verify",file,review),"EXPORT_DIGEST_MISMATCH");
    await writeFile(file,raw);
    await writeFile(review,JSON.stringify({...envelope,reviewedPlanHash:"0".repeat(64)}));
    reject(run("verify",file,review),"PLAN_CHANGED");
    await writeFile(file,JSON.stringify({...slice,users:[{...users[0],email:"never-output@example.invalid"},...users.slice(1)]}));
    reject(run("plan",file),"INVALID_SOURCE");
    assert.equal(run("apply",file,review).status,2);
  }finally{await rm(dir,{recursive:true,force:true});}
});
