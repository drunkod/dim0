import assert from "node:assert/strict";
import {controlledFinanceFetch} from "./wave110-finance-fixture.mjs";
// Test-only launch, no production route or service configuration changes.
assert.equal(process.env.DIM0_WAVE110_FINANCE_FIXTURE,"1");
assert.equal(process.env.PATCHBOARD_PRIVATE_DIM0_ONLY,"1");
assert.equal(process.env.SASH_AI_FINANCE_PROVIDER,"yahoo-chart");
assert.ok(process.env.PATCHBOARD_PRIVATE_ROOT);
assert.ok(new URL(process.env.PATCHBOARD_PRIVATE_ORIGIN).hostname.endsWith(".localhost"));
const original=globalThis.fetch;
globalThis.fetch=async (input,options)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.hostname==="query1.finance.yahoo.com")return controlledFinanceFetch(url,options);
  // No real third-party fetch during this controlled process.
  if(url.hostname==="localhost"||url.hostname==="127.0.0.1"||url.hostname.endsWith(".localhost"))return original(input,options);
  throw Error("Unexpected non-loopback provider request in Wave110 fixture");
};
