import assert from "node:assert/strict";

/** Separate the real assistant tool turns from its tool-free summary requests. */
export async function fulfillContextSummary(route,body){
  const messages=body.messages??[];
  if(!messages.some(m=>m.role==="system"&&typeof m.content==="string"&&m.content.startsWith("Update the running conversation summary.")))return false;
  assert.ok(!body.tools||body.tools.length===0,"summary must not have mutation tools");
  const input=JSON.parse(messages.at(-1).content);
  assert.equal(typeof input.summary,"string");
  assert.equal(typeof input.latest,"string");
  assert.ok(input.latest.length>0&&input.latest.length<=12000);
  const text="Fixture summary: preserve user intent and committed board entity IDs.";
  const payload=body.stream?{contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta:{content:text}}]})+"\n\ndata: [DONE]\n\n"}:{json:{choices:[{message:{role:"assistant",content:text},finish_reason:"stop"}]}};
  await route.fulfill(payload);
  return true;
}
