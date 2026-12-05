import {DatabaseSync} from "node:sqlite";
import {assistantManagedModelRequest} from "../../src/assistant-managed-model-route.ts";
import {createSyntheticManagedPolicy} from "./wave76-managed-policy.ts";
import {createFixtureUsageStore} from "./wave77-usage-store.ts";
import {createDurableManagedMeter} from "./wave77-durable-meter.ts";
import {createFixtureMeteredPort} from "./wave77-metered-port.ts";

const [file,subjectId,accountId,runId,nowText]=process.argv.slice(2);
const scope={subjectId,accountId},now=Number(nowText),clock=()=>now;
const db=new DatabaseSync(file);
const store=createFixtureUsageStore(db),policy=createSyntheticManagedPolicy([{...scope,billingEnabled:true,row:null}],[{id:"fixture-lite",tier:"lite",configured:true}],clock);
const meter=createDurableManagedMeter(store,policy.entitlement,clock);
let calls=0;
const port=createFixtureMeteredPort(policy,meter,async()=>{calls++;return {choices:[{message:{role:"assistant",content:"synthetic result"}}]}});
const origin="https://wave77-race.invalid";
process.once("message",async msg=>{
  try{
    if(msg!=="go")throw Error("Invalid fixture barrier");
    const request=new Request(origin+"/patchboard-private/api/assistant-model/complete",{
      method:"POST",headers:{origin,"x-expected-subject-id":subjectId,"x-expected-account-id":accountId,"x-run-id":runId},
      body:JSON.stringify({model:"auto",messages:[{role:"user",content:"synthetic process request"}]})});
    const response=await assistantManagedModelRequest(request,scope,port);
    const body=await response.json();
    db.close();
    process.send({kind:"result",pid:process.pid,runId,status:response.status,providerCalls:calls,body},()=>process.disconnect());
  }catch(error){try{db.close()}catch{};process.send({kind:"error",message:String(error)},()=>{process.exitCode=1;process.disconnect()});}
});
process.send({kind:"ready",pid:process.pid});
