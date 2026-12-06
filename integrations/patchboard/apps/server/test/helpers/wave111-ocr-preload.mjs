import assert from "node:assert/strict";
import {controlledOcrFetch} from "./wave111-ocr-fixture.mjs";
assert.equal(process.env.DIM0_WAVE111_OCR_FIXTURE,"1");
assert.equal(process.env.PATCHBOARD_PRIVATE_DIM0_ONLY,"1");
assert.ok(process.env.PATCHBOARD_PRIVATE_ROOT);
assert.ok(new URL(process.env.PATCHBOARD_PRIVATE_ORIGIN).hostname.endsWith(".localhost"));
assert.ok(!process.env.SASH_AI_MISTRAL_OCR_KEY);
const original=globalThis.fetch;
globalThis.fetch=async (input,options)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.hostname==="api.mistral.ai")return controlledOcrFetch(input,options);
  if(url.hostname==="localhost"||url.hostname==="127.0.0.1"||url.hostname.endsWith(".localhost"))return original(input,options);
  throw Error("Unexpected non-loopback provider request in Wave111 fixture");
};
