import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const endpoint="https://api.openai.com/v1/chat/completions";
const oldFact="cobalt-otter-8241";

/** Prove composer history coverage and selection context with a synthetic provider. */
export async function assistantContextCompactionProof({owner,board,origin,authorize,connect,success,save}){
  const page=owner.page,opt={timeout:30000},writer=await connect(await authorize(owner,board,"board:read board:write","Assistant context compaction proof"));
  const call=(name,args)=>writer.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const first=randomUUID(),other=randomUUID(),selected=randomUUID(),unselected=randomUUID();
  const url=origin+"/boards/"+board+"?root_id="+first+"&center="+selected;
  const prompts=Array.from({length:10},(_,i)=>i===0?"Durable older fact: "+oldFact:"Compaction prompt "+String(i+1).padStart(2,"0")+" unique-marker-"+String(i+1).padStart(2,"0")+"-end");
  const answers=prompts.map((_,i)=>"Compaction response "+String(i+1).padStart(2,"0")+" response-marker-"+String(i+1).padStart(2,"0")+"-end");
  const failurePrompt="Failure-path prompt unique-failure-11",failureAnswer="Failure retention response fact: uncovered-from-summary-10";
  const markerOf=text=>text.split(" ").at(-1);
  let injectedFailures=0;
  let summaryRequests=0,summaryFailures=0,modelRequests=0,coveredFacts=[],finalMain=null,failureMain=null;
  const omissions=[];
  const route=async requestRoute=>{
    const body=requestRoute.request().postDataJSON();
    const msgs=body.messages??[],system=msgs.find(m=>m.role==="system"&&typeof m.content==="string")?.content??"";
    if(system.startsWith("Update the running conversation summary.")){
      assert.ok(!body.tools||body.tools.length===0,"summary request must be tool-free");
      const input=JSON.parse(msgs.at(-1).content);assert.equal(typeof input.summary,"string");assert.equal(typeof input.latest,"string");
      summaryRequests++;
      if(summaryFailures){summaryFailures--;injectedFailures++;await requestRoute.fulfill({status:400,contentType:"application/json",body:JSON.stringify({error:{message:"Controlled summary failure"}})});return;}
      const material=input.summary+"\n"+input.latest;
      const markers=[...prompts,...answers].map(markerOf);
      coveredFacts=markers.filter(marker=>material.includes(marker));
      const text="Verified transcript markers: "+coveredFacts.join(" ");
      const stream=body.stream;
      await requestRoute.fulfill(stream?{contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta:{content:text}}]})+"\n\ndata: [DONE]\n\n"}:{json:{choices:[{message:{role:"assistant",content:text},finish_reason:"stop"}]}});
      return;
    }
    modelRequests++;
    const plain=msgs.map(m=>({role:m.role,content:typeof m.content==="string"?m.content:Array.isArray(m.content)?m.content.filter(p=>p.type==="text").map(p=>p.text).join("\n"):""}));
    const user=plain.filter(m=>m.role==="user").at(-1)?.content??"";
    const turn=[...prompts,failurePrompt].findIndex(prompt=>user.includes(prompt));
    assert.notEqual(turn,-1,"outgoing composer request must contain current unique prompt");
    if(turn===9){
      const checkpoint=await page.evaluate(async({board,subjectId,accountId})=>{
        const db=await new Promise((ok,no)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
        try{
          const all=store=>new Promise((ok,no)=>{const r=db.transaction(store,"readonly").objectStore(store).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
          const prefix="jazz-assistant:v2:"+[subjectId,accountId,board].map(encodeURIComponent).join(":")+":";
          const chats=(await all("chats")).filter(row=>row.id.startsWith(prefix));
          if(chats.length!==1)return {chatCount:chats.length};
          const chat=chats[0],rows=(await all("chat_messages")).filter(row=>row.chatUid===chat.id).sort((a,b)=>a.order-b.order);
          const n=chat.contextTurnAt??0;
          const json=JSON.stringify(rows.slice(0,n).map(m=>[m.id,m.role,m.content.markdown,m.properties?.reasoning?.reasoning,m.properties?.context?.text]));
          const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(json))),b=>b.toString(16).padStart(2,"0")).join("");
          return {chatCount:1,count:n,hashMatches:n>0&&chat.jazzContextPrefixHash===digest,summary:chat.context,rows:rows.length};
        }finally{db.close()}
      },{board,subjectId:owner.identity.id,accountId:owner.identity.accountId});
      finalMain={messages:plain,system,checkpoint};
    }
    if(turn===10)failureMain={messages:plain,system};
    const text=turn===10?failureAnswer:answers[turn];
    await requestRoute.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta:{content:text}}]})+"\n\ndata: [DONE]\n\n"});
  };
  try{
    await call("create_folder",{id:first,title:"First context folder",x:0,y:0,parent_id:null});
    await call("create_folder",{id:other,title:"Other context folder",x:1400,y:0,parent_id:null});
    await call("write_note",{id:selected,title:"Selected context fixture",markdown:"Selected body amber 7231",note_type:"rectangle",x:80,y:120,parent_id:first});
    await call("write_note",{id:unselected,title:"Other folder fixture",markdown:"Other body",note_type:"rectangle",x:80,y:120,parent_id:other});
    await page.setViewportSize({width:1280,height:820});
    await navigateStyled(page,url);
    await page.getByRole("button",{name:"Model settings",exact:true}).click();
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await page.getByLabel("Provider API key").fill("synthetic-context-proof");
    const vision=page.getByRole("checkbox",{name:"Send board screenshots to the selected provider"});
    if(await vision.count())await vision.uncheck();
    await page.getByRole("button",{name:"Done",exact:true}).click();
    await page.route(endpoint,route);
    await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
    for(let i=0;i<prompts.length;i++){
      await page.getByLabel("Ask this board").fill(prompts[i]);
      await page.getByRole("button",{name:"Send",exact:true}).click();
      await expect(page.getByRole("log")).toContainText(answers[i],opt);
      await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
    }
    assert.ok(finalMain,"turn 10 must reach provider");
    const mainHistory=finalMain.messages.filter(m=>m.role!=="system");
    const earlier=prompts.slice(0,9);
    const outgoing=mainHistory.map(m=>m.content).join("\n");
    const systemContext=finalMain.system+"\n"+mainHistory.at(-1).content;
    assert.ok(systemContext.includes(selected)&&systemContext.includes("Selected context fixture")&&systemContext.includes("Selected body amber 7231"),"selected note context must be present");
    assert.ok(systemContext.includes("Other folder fixture")&&systemContext.includes(first)&&systemContext.includes('"current_folder":"'+first+'"'),"cross-folder board inventory and current folder semantics must be present");
    assert.ok(systemContext.includes('"active_page":null'),"no active page should be represented as null");
    const summary=finalMain.system.match(/<conversation>\n([\s\S]*?)\n<\/conversation>/)?.[1]??"";
    for(const prompt of earlier)if(!outgoing.includes(prompt)&&!summary.includes(prompt.split(" ").at(-1)))omissions.push(prompt);
    const coveredEarlier=[...earlier,...answers.slice(0,9)].every(message=>outgoing.includes(message)||summary.includes(markerOf(message)));
    const verifiedTrim=coveredEarlier&&earlier.some(prompt=>!outgoing.includes(prompt))&&finalMain.checkpoint.hashMatches&&finalMain.checkpoint.count===18&&finalMain.checkpoint.summary===summary;
    assert.ok(modelRequests>=10,"composer must send ten main-model requests");
    assert.ok(summaryRequests>0,"turn 10 should attempt server-backed summary refresh");

    // Controlled failure on the next summary refresh; use a distinct turn fact and
    // ensure all prior user and assistant rows remain available to the provider.
    summaryFailures=1;
    await page.getByLabel("Ask this board").fill(failurePrompt);
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByRole("log")).toContainText(failureAnswer,opt);
    await expect(page.getByLabel("Ask this board")).toBeEnabled(opt);
    assert.ok(failureMain,"failure-path turn must reach main provider");
    const failureHistory=failureMain.messages.filter(m=>m.role!=="system").map(m=>m.content).join("\n");
    const failureRetention=prompts.every(prompt=>failureHistory.includes(prompt))&&answers.slice(0,10).every(answer=>failureHistory.includes(answer));
    const result={summaryRequests,modelRequests,injectedFailures,checkpoint:finalMain.checkpoint,verifiedTrim,coveredEarlier,omissions,summaryFactCoverage:coveredFacts,
      failureRetention,selectionContext:true,rootFolder:first,otherFolder:other,selectedNote:selected,otherNote:unselected,
      currentFolder:first,activePage:null,diagnostic:{turn10System:finalMain.system,turn10Messages:finalMain.messages,turn11Messages:failureMain.messages}};
    await save("assistant-context-compaction-result",result);
    assert.equal(injectedFailures,1);
    assert.ok(failureRetention,"summary failure must retain every uncovered earlier user and assistant message");
    assert.ok(verifiedTrim,"turn 10 must prove verified summary coverage and actual history trimming");
    assert.equal(mainHistory.length,7,"six prior messages and the current prompt");
    assert.ok(!outgoing.includes(oldFact)&&summary.includes(oldFact),"old fact must be represented by the verified summary");
    console.log("ASSISTANT_CONTEXT_COMPACTION_PASS",JSON.stringify({verifiedTrim,failureRetention,summaryRequests,modelRequests}));
  }finally{await page.unroute(endpoint,route);await writer.close();}
}
