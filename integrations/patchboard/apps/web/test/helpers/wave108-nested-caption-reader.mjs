import assert from "node:assert/strict";
import {readMovedBodyAdoption} from "./wave99-adoption-reader.mjs";

// Reuse the independent OAuth/REST/MCP layer and reload proof. Additionally
// assert exact nested parent hierarchy and full payload equality for every
// untouched row, not just Markdown text and versions.
export async function readNestedCaptionAdoption(args){
  const {rows,initialRows,folderIds,folderParents,noteIds,finalParents,bodies,movedIndices,captions,captionIndices}=args;
  assert.equal(rows.length,7);
  assert.deepEqual(folderIds.map(id=>rows.find(row=>row.id===id).payload.parentId??null),folderParents);
  assert.equal(folderParents[0],null);
  assert.deepEqual(folderParents.slice(1),[folderIds[0],folderIds[0]]);
  for(const old of initialRows){
    const row=rows.find(next=>next.id===old.id);
    assert.ok(row);
    const index=noteIds.indexOf(old.id);
    if(movedIndices.includes(index)){
      assert.deepEqual(row,{...old,version:2,updatedBy:args.owner.identity.accountId,payload:{...old.payload,version:2,parentId:finalParents[index],...(captionIndices.includes(index)?{label:{...old.payload.label,markdown:captions[index]}}:{})}});
    }else assert.deepEqual(row,old);
  }
  for(const [i,id] of noteIds.entries()){
    const row=rows.find(value=>value.id===id);
    assert.equal(row.payload.parentId,finalParents[i]);
    assert.equal(row.payload.content.markdown,bodies[i]);
  }
  const independent=await readMovedBodyAdoption(args);
  assert.equal(independent.independentViewerReload,true);
  assert.equal(independent.independentCaptionReadback,true);
  assert.equal(independent.captionMetadataPreserved,true);
  assert.equal(independent.independentMcp,true);
  assert.equal(independent.readOnlyGrant,true);
  assert.equal(independent.privacy.length,3);
  assert.ok(independent.privacy.every(item=>item.directoryAbsent&&item.canvasStatus===403));
  return {...independent,exactNestedHierarchy:true,unchangedRows:5};
}
