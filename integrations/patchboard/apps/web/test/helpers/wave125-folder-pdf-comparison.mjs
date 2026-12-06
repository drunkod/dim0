import assert from "node:assert/strict";

export function compareFolderPdfTail(first,tail,noteId,body,caption,second){
  assert.deepEqual(tail.initial,first);assert.equal(tail.previousCapturedSeq,first.capturedSeq);
  assert.ok(tail.capturedSeq>first.capturedSeq);assert.equal(tail.previous.length,first.entities.length);
  assert.equal(tail.entities.length,first.entities.length);
  const byId=new Map(tail.entities.map(row=>[row.payload.id,row]));
  assert.equal(byId.size,first.entities.length);
  for(const row of first.entities){
    const changed=row.payload.id===noteId;
    assert.deepEqual(byId.get(row.payload.id),changed?{...row,payload:{...row.payload,label:{...row.payload.label,markdown:caption},content:{...row.payload.content,markdown:body}}}:row.payload.id===second.id?{...row,payload:{...row.payload,content:{...row.payload.content,markdown:second.body}}}:row);
  }
  assert.ok(byId.has(noteId));assert.ok(byId.has(second.id));
}

export function compareFolderPdfRows(before,after,noteId,body,caption,second){
  assert.equal(before.length,5);assert.equal(after.length,before.length);
  const byId=new Map(after.map(row=>[row.id,row]));assert.equal(byId.size,before.length);
  const original=before.find(row=>row.id===noteId),committed=byId.get(noteId);
  assert.equal(original.version,1);assert.equal(committed.version,2);
  assert.deepEqual(committed.payload,{...original.payload,version:2,label:{...original.payload.label,markdown:caption},content:{...original.payload.content,markdown:body}});
  assert.equal(committed.id,original.id);assert.equal(committed.kind,original.kind);
  const secondOriginal=before.find(row=>row.id===second.id),secondCommitted=byId.get(second.id);
  assert.equal(secondOriginal.version,1);assert.equal(secondCommitted.version,2);
  assert.equal(secondOriginal.payload.parentId,second.parentId);
  assert.deepEqual(secondCommitted,{...secondOriginal,version:2,updatedBy:committed.updatedBy,payload:{...secondOriginal.payload,version:2,content:{...secondOriginal.payload.content,markdown:second.body}}});
  for(const row of before)if(row.id!==noteId&&row.id!==second.id)assert.deepEqual(byId.get(row.id),row);
  return {original,committed,secondOriginal,secondCommitted,otherRowsUnchanged:true,onlyTwoNotesChanged:true,versionAdvancedOnce:true};
}

export function compareLocalCapture(before,after){
  assert.equal(before.board.kind,"local-only");assert.equal(after.board.kind,"synced");
  for(const key of ["documents","chunks","messages","chats"])assert.deepEqual(after[key],before[key]);
}
