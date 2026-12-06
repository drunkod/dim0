import assert from "node:assert/strict";
import {fetchTradingData} from "../../src/finance-trading.ts";

// Run only in the disposable test environment. Observe existing opt-in;
// never enable it for this live check, and never print configuration values.
const configured=process.env.SASH_AI_FINANCE_PROVIDER==="yahoo-chart";
const result={configured,controlledFixture:false,liveAttempted:false,livePassed:false,symbol:"AAPL",range:"1d"};
if(configured){
  result.liveAttempted=true;
  try{
    const data=await fetchTradingData(result.symbol,result.range);
    assert.equal(data.snapshot.ticker,result.symbol);
    assert.ok(data.points.length>0&&data.points.every(p=>Number.isFinite(p.t)&&Number.isFinite(p.v)&&p.v>0));
    result.livePassed=true;result.points=data.points.length;result.asOf=data.snapshot.as_of;
  }catch(error){result.status=typeof error?.status==="number"?error.status:null;result.reason="Configured provider did not return valid data"}
}else result.reason="No yahoo-chart opt-in in disposable environment";
console.log(JSON.stringify(result));
