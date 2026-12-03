import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

export async function localSheetImageProof({owner,origin,save,evidence}){
  const page=owner.page,opt={timeout:30000},dir=origin+"/boards",uploads=[];
  const monitor=req=>{
    const u=new URL(req.url());
    if(["POST","PUT","PATCH"].includes(req.method())&&(/\/files(?:\/|$)/.test(u.pathname)||u.pathname==="/patchboard-private/api/assets"))uploads.push({method:req.method(),pathname:u.pathname});
  };
  page.on("request",monitor);
  const localRows=(id)=>page.evaluate(async id=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("dim0");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{
      const tx=db.transaction(["boards","snapshots","oplog"],"readonly");
      const get=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
      const [meta,snapshot,oplog]=await Promise.all([get(tx.objectStore("boards").get(id)),get(tx.objectStore("snapshots").get(id)),get(tx.objectStore("oplog").getAll(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])))]);
      return {meta,snapshot,oplog};
    }finally{db.close()}
  },id);
  try{
    await page.setViewportSize({width:1192,height:756});await navigateStyled(page,dir);
    await page.getByRole("list",{name:"On this device"}).getByText("New Board",{exact:true}).click();
    await expect(page).toHaveURL(/\/local\/.+/,opt);
    const localUrl=page.url(),boardId=new URL(localUrl).pathname.split("/")[2];
    await expect(page.getByRole("button",{name:"Note",exact:true})).toBeVisible(opt);
    await page.getByRole("button",{name:"Note",exact:true}).click();
    await page.mouse.move(350,250);await page.mouse.down();await page.mouse.move(720,520,{steps:10});await page.mouse.up();
    const sheetId=async()=>((await localRows(boardId)).oplog??[]).flatMap(row=>row.batch.ops??[]).find(op=>op.type==="node.add"&&op.node.type==="sheet")?.node?.id??null;
    await expect.poll(sheetId,opt).not.toBeNull();const id=await sheetId(),sheetUrl=localUrl+"/sheets/"+id;
    await navigateStyled(page,sheetUrl);
    const edit=page.locator(".tiptap-editor:not(.sheet-inline-tiptap) .tiptap");
    await expect(edit).toHaveAttribute("contenteditable","true",opt);await edit.click();
    const expected=await page.evaluate(async()=>{
      const c=document.createElement("canvas");c.width=64;c.height=48;
      const ctx=c.getContext("2d");ctx.fillStyle="#1259af";ctx.fillRect(0,0,64,48);ctx.fillStyle="#fff";ctx.fillRect(8,8,24,24);
      const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));
      const bitmap=await createImageBitmap(blob),out=document.createElement("canvas");out.width=64;out.height=48;out.getContext("2d").drawImage(bitmap,0,0,64,48);bitmap.close();
      const canonical=await new Promise(resolve=>out.toBlob(resolve,"image/png"));
      const b64=async blob=>btoa(Array.from(new Uint8Array(await blob.arrayBuffer()),x=>String.fromCharCode(x)).join(""));
      return {input:await b64(blob),canonical:await b64(canonical)};
    });
    const dt=await page.evaluateHandle(async input=>{
      const bytes=Uint8Array.from(atob(input),c=>c.charCodeAt(0)),dt=new DataTransfer();
      dt.items.add(new File([bytes],"local-sheet-fixture.png",{type:"image/png"}));return dt;
    },expected.input);
    await edit.evaluate((el,dt)=>el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true})),dt);
    const img=edit.locator("img");
    await expect(img).toHaveCount(1,opt);
    const dataUrl="data:image/png;base64,"+expected.canonical;
    await expect(img).toHaveAttribute("src",dataUrl,opt);
    const decoded=()=>img.evaluate(el=>({complete:el.complete,width:el.naturalWidth,height:el.naturalHeight}));
    await expect.poll(decoded,opt).toEqual({complete:true,width:64,height:48});
    await expect.poll(async()=>{const r=await localRows(boardId);return JSON.stringify([r.snapshot,r.oplog]).includes(dataUrl)},opt).toBe(true);
    assert.equal((await localRows(boardId)).meta.kind,"local-only");
    await navigateStyled(page,localUrl);await navigateStyled(page,sheetUrl);
    await expect(img).toHaveAttribute("src",dataUrl,opt);await expect.poll(decoded,opt).toEqual({complete:true,width:64,height:48});
    await page.reload({waitUntil:"load"});
    await expect(page).toHaveURL(sheetUrl,opt);await expect(img).toHaveAttribute("src",dataUrl,opt);await expect.poll(decoded,opt).toEqual({complete:true,width:64,height:48});
    const stored=await localRows(boardId);assert.equal(stored.meta.kind,"local-only");
    assert.ok(JSON.stringify([stored.snapshot,stored.oplog]).includes(dataUrl));assert.deepEqual(uploads,[]);
    const bytes=Buffer.from(expected.canonical,"base64"),sha256=createHash("sha256").update(bytes).digest("hex");
    await page.screenshot({path:join(evidence,"diagnostics","local-sheet-image-reload.png"),animations:"disabled"});
    await save("local-sheet-image-result",{boardId,sheetId:id,width:64,height:48,byteLength:bytes.length,sha256,localOnly:true,realEditorPaste:true,reopened:true,reloaded:true,persistedDataUrl:true,uploads:0});
    console.log("LOCAL_SHEET_IMAGE_PASS");
  }finally{page.off("request",monitor)}
}
