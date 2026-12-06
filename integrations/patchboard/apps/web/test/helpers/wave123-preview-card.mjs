import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export const previewLocalInventory=(page,boardId)=>page.evaluate(async boardId=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["documents","chunks","boards","chats","chat_messages"],"readonly");
      const get=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
      const [documents,chunks,board,chats]=await Promise.all([get(tx.objectStore("documents").index("by-board").getAll(IDBKeyRange.only(boardId))),get(tx.objectStore("chunks").index("by-board").getAll(IDBKeyRange.only(boardId))),get(tx.objectStore("boards").get(boardId)),get(tx.objectStore("chats").index("by-board").getAll(IDBKeyRange.only(boardId)))]);
      const messages=(await Promise.all(chats.map(chat=>get(tx.objectStore("chat_messages").getAll(IDBKeyRange.bound([chat.id,""],[chat.id,"\uffff"])))))).flat();
      return {documents,chunks,kind:board.kind,chats,messages};
    }finally{db.close()}
  },boardId);

export async function assertReopenedPreview({page,url,inventory,before,denied,approved,deniedMessage,source,answer,open,drawer,opt}){
  const message=approved.messages.find(m=>m.content?.markdown===answer);assert.ok(message);
  assert.notEqual(message.chatUid,deniedMessage.chatUid);
  const chat=approved.chats.find(c=>c.id===message.chatUid);assert.ok(chat?.label);
  const output=message.properties.reasoning.reasoning.find(s=>s.name==="preview_link"&&s.state==="completed")?.output;
  assert.deepEqual(output,{type:"web_search",answer:"",searchResults:[{type:"url",url:source.url,title:source.title,content:source.description}]});
  for(const old of before.messages)assert.deepEqual(approved.messages.find(m=>m.id===old.id),old);
  assert.deepEqual(approved.messages.filter(m=>m.chatUid===deniedMessage.chatUid),denied.messages.filter(m=>m.chatUid===deniedMessage.chatUid));
  await navigateStyled(page,url);
  const after=await inventory();assert.deepEqual(after.messages,approved.messages);
  assert.deepEqual(after.documents,before.documents);assert.deepEqual(after.chunks,before.chunks);assert.equal(after.kind,"local-only");
  await open();await drawer().getByRole("button",{name:"Open chat history",exact:true}).click();
  await page.getByRole("menuitem").filter({hasText:chat.label}).click();
  await expect(drawer().getByText(answer,{exact:true})).toBeVisible(opt);
  const heading=drawer().getByRole("heading",{name:"Preview link",exact:true});
  await expect(heading).toHaveCount(1,opt);
  const container=heading.locator("../..");
  await container.getByRole("button",{name:"Expand details",exact:true}).click();
  const link=container.locator('a[href="'+source.url+'"]');
  await expect(link).toHaveCount(1,opt);await link.hover();
  await expect(page.getByText(source.title,{exact:true})).toBeVisible(opt);
  await expect(page.getByText(source.description,{exact:true})).toBeVisible(opt);
  await drawer().getByRole("button",{name:"Close",exact:true}).click();
  return {originChatId:message.chatUid,deniedChatId:deniedMessage.chatUid,originTranscriptUnchanged:true,persistedAnnotation:output,visibleReopenedTitle:true,visibleReopenedDescription:true,reopened:true};
}
