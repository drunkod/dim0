import assert from "node:assert/strict";
assert.equal(process.env.DIM0_WAVE126_MULTI_PDF_OCR_FIXTURE,"1");
assert.equal(process.env.PATCHBOARD_PRIVATE_DIM0_ONLY,"1");
assert.ok(process.env.PATCHBOARD_PRIVATE_ROOT);
assert.ok(new URL(process.env.PATCHBOARD_PRIVATE_ORIGIN).hostname.endsWith(".localhost"));
assert.equal(process.env.SASH_AI_LOCAL_MISTRAL_OCR,"1");
assert.equal(process.env.SASH_AI_MISTRAL_OCR_KEY,"synthetic-wave116-server");
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.hostname==="api.mistral.ai"){
    assert.equal(url.href,"https://api.mistral.ai/v1/ocr");
    assert.equal(init?.method,"POST");assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer synthetic-wave116-server");
    const body=JSON.parse(init.body),prefix="data:application/pdf;base64,";
    assert.equal(body.model,"mistral-ocr-latest");assert.equal(body.include_image_base64,false);
    assert.equal(body.document.type,"document_url");assert.ok(body.document.document_url.startsWith(prefix));
    const bytes=Buffer.from(body.document.document_url.slice(prefix.length),"base64");
    assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
    const raw=bytes.toString("latin1");
    assert.ok(raw.includes("/Count 2"));
    if(!raw.includes("/Subtype /Image"))return Response.json({fixture:"controlled parser failure"},{status:500});
    assert.equal((raw.match(/\/Subtype \/Image/g)||[]).length,2);
    assert.ok(!raw.includes("PAGE ONE DECOY")&&!raw.includes("The amber lighthouse is ready.")&&!raw.includes("SAPPHIRE FIRST PAGE")&&!raw.includes("The cobalt observatory is ready."));
    const cobalt=raw.endsWith("\n%WAVE126_COBALT\n");
    return Response.json({pages:[{index:0,markdown:cobalt?"SAPPHIRE FIRST PAGE":"PAGE ONE DECOY"},{index:1,markdown:cobalt?"The cobalt observatory is ready.":"The amber lighthouse is ready."}]});
  }
  if(url.hostname==="localhost"||url.hostname==="127.0.0.1"||url.hostname.endsWith(".localhost"))return original(input,init);
  throw Error("Unexpected non-loopback provider request in Wave126 fixture");
};
