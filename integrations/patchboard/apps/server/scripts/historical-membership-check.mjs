import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {
  HistoricalMembershipPreflightError,planHistoricalBoardMemberships,verifyHistoricalMembershipReview,
} from "../src/historical-membership-preflight.ts";

// Simulate an empty target only. No account, database, network or apply operation.
const empty={one:async()=>null,all:async()=>[]};

/** Reject invalid bytes without printing paths, identities or input values. */
function decode(bytes,code){
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
  catch{throw new HistoricalMembershipPreflightError(code);}
}

/** Compare a frozen slice with an independently supplied review, or preview its checksums. */
async function check(args){
  const [mode,source,review]=args;
  if(!((mode==="plan"&&args.length===2)||(mode==="verify"&&args.length===3))){
    console.error("Usage: node --import tsx scripts/historical-membership-check.mjs plan <slice.json> | verify <slice.json> <review.json>");
    process.exitCode=2;
    return;
  }
  const bytes=await readFile(source);
  const {plan,exportDigest}=mode==="verify"
    ? await verifyHistoricalMembershipReview(empty,bytes,decode(await readFile(review),"INVALID_REVIEW"))
    : {plan:await planHistoricalBoardMemberships(empty,decode(bytes,"INVALID_SOURCE")),
       exportDigest:createHash("sha256").update(bytes).digest("hex")};
  console.log(JSON.stringify({mode,target:"synthetic-empty",applied:false,version:plan.version,
    counts:Object.fromEntries(["owner","editor","viewer"].map(role=>[role,plan.members.filter(m=>m.targetRole===role).length])),
    exportDigest,planHash:plan.planHash}));
}

try{await check(process.argv.slice(2));}
catch(error){
  console.error(error instanceof HistoricalMembershipPreflightError?error.code:"CHECK_FAILED");
  process.exitCode=1;
}
