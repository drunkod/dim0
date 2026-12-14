import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {decodeHistoricalMembershipJson,verifyHistoricalMembershipReview} from "../src/historical-membership-preflight.ts";

/** Exercise the operator entry point rather than reimplementing its result. */
function run(...args){
  const script=fileURLToPath(new URL("../scripts/historical-membership-check.mjs",import.meta.url));
  return spawnSync(process.execPath,["--import","tsx",script,...args],{encoding:"utf8",timeout:20000});
}

// Independent synthetic v1 vector. Preserve the final LF: approval covers 741 bytes.
const raw=`{
"graph":{"id":8,"uid":"aaaaaaaaaaaa4aaa8aaaaaaaaaaaaaaa","visibility":"private","readonly":false,"deleted_at":null},
"users":[{"id":1,"uid":"A"},{"id":2,"uid":"B"},{"id":3,"uid":"C"}],
"graph_user":[
{"id":21,"graph_id":8,"user_id":1,"role":"owner","created_at":"2000-01-01"},
{"id":22,"graph_id":8,"user_id":2,"role":"member","created_at":"2000-01-02"},
{"id":23,"graph_id":8,"user_id":3,"role":"viewer","created_at":"2000-01-03"}],
"mapping":[
{"sourceUserId":1,"sourceUserUid":"A","targetAccountId":"10000000-0000-4000-8000-000000000001"},
{"sourceUserId":2,"sourceUserUid":"B","targetAccountId":"10000000-0000-4000-8000-000000000002"},
{"sourceUserId":3,"sourceUserUid":"C","targetAccountId":"10000000-0000-4000-8000-000000000003"}]
}
`;
const envelope={
  version:1,
  boardId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  exportDigest:"aa0c41e46b6263ee4e90cfcc5e9a1f1ddeb9e09f9df3d59bb5678ee210a68248",
  reviewedPlanHash:"67c626c388fe2f6ec8c7c71aeb615c685b592beb070bdd3eceea90cb8d04a306",
};

function reject(result,code){
  assert.equal(result.status,1);
  assert.equal(result.stdout,"");
  assert.equal(result.stderr.trim(),code);
}

test("offline #110 slice: reviewed bytes match, drift and extra fields rejected without disclosure",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"dim0-offline-110-"));
  const file=join(dir,"slice.json"),review=join(dir,"review.json");
  const {exportDigest,reviewedPlanHash:planHash}=envelope;
  const slice=JSON.parse(raw);
  assert.equal(Buffer.byteLength(raw),741);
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
    await writeFile(file,raw+" ");
    reject(run("verify",file,review),"EXPORT_DIGEST_MISMATCH");
    await writeFile(file,raw);
    await writeFile(review,JSON.stringify({...envelope,reviewedPlanHash:"0".repeat(64)}));
    reject(run("verify",file,review),"PLAN_CHANGED");
    await writeFile(file,JSON.stringify({...slice,users:[{...slice.users[0],email:"never-output@example.invalid"},...slice.users.slice(1)]}));
    reject(run("plan",file),"INVALID_SOURCE");
    assert.equal(run("apply",file,review).status,2);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test("ambiguous or invalid source fails plan and verify even with the exact export digest",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"dim0-offline-110-"));
  const file=join(dir,"slice.json"),review=join(dir,"review.json");
  const noRead=()=>assert.fail("invalid source reached the target");
  const badUtf8=Buffer.from(raw);
  badUtf8[badUtf8.indexOf("2000")]=0xff;
  try{
    for(const input of [
      raw.replace('"role":"viewer"','"role":"owner","role":"viewer"'),
      raw.replace('"sourceUserUid":"B"','"sourceUserUid":"never-output","sourceUser\\u0055id" : "B"'),
      raw.replace('"users":','"users":[],"users":'),
      raw+"never-output",
      "\uFEFF"+raw,
      badUtf8,
    ]){
      const bytes=Buffer.from(input);
      const approval={...envelope,exportDigest:createHash("sha256").update(bytes).digest("hex")};
      await writeFile(file,bytes);
      await writeFile(review,JSON.stringify(approval));
      reject(run("plan",file),"INVALID_SOURCE");
      reject(run("verify",file,review),"INVALID_SOURCE");
      await assert.rejects(verifyHistoricalMembershipReview({one:noRead,all:noRead},bytes,approval),
        {code:"INVALID_SOURCE"});
    }
  }finally{await rm(dir,{recursive:true,force:true});}
});

test("verify refuses ambiguous or invalid review bytes without disclosing the input",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"dim0-offline-110-"));
  const file=join(dir,"slice.json"),review=join(dir,"review.json");
  const valid=JSON.stringify(envelope);
  try{
    await writeFile(file,raw);
    for(const input of [
      valid.replace("{",'{"version":0,'),
      valid.replace("{",'{"\\u0062oardId":"never-output",'),
      valid+"never-output",
      "\uFEFF"+valid,
      Buffer.concat([Buffer.from(valid),Buffer.from([0xff])]),
    ]){
      await writeFile(review,input);
      reject(run("verify",file,review),"INVALID_REVIEW");
    }
  }finally{await rm(dir,{recursive:true,force:true});}
});

test("decoded names are scoped by object, including objects inside nested arrays",()=>{
  const decode=text=>decodeHistoricalMembershipJson(Buffer.from(text),"INVALID_SOURCE");
  const valid='{"a":[[{"a":"\\\"a\\\":{}\\\\"},{"\\u0061":null}]]}';
  assert.deepEqual(decode(valid),JSON.parse(valid));
  assert.throws(()=>decode('{"a":[[{"a":1,"\\u0061":1}]]}'),{code:"INVALID_SOURCE"});
});
