import test from "node:test";
import assert from "node:assert/strict";
import {compareInkBands,groupInkBands} from "./text-ink-bands.mjs";

const hosted=[[27,27],[30,33],[36,36],[50,60],[75,84],[98,107],[125,132]];
const hostedExport=[[59,85],[115,140],[144,145],[171,196],[226,251],[280,306]];
const local=[[26,27],[29,36],[50,60],[75,84],[98,107],[125,132]];
const localExport=[[58,84],[115,139],[144,145],[170,196],[225,250],[279,305]];

test("hosted raster evidence groups to five aligned lines",()=>{
  const result=compareInkBands(hosted,164,hostedExport,378,164);
  assert.equal(result.canvas.length,5);
  assert.equal(result.exported.length,5);
  assert.equal(result.valid,true);
  assert.deepEqual(hosted,[[27,27],[30,33],[36,36],[50,60],[75,84],[98,107],[125,132]]);
});

test("previous local raster evidence groups to five aligned lines",()=>{
  const result=compareInkBands(local,164,localExport,378,164);
  assert.equal(result.canvas.length,5);
  assert.equal(result.exported.length,5);
  assert.equal(result.valid,true);
});

test("missing, extra, or displaced line remains a failure",()=>{
  assert.equal(compareInkBands(hosted.slice(3),164,hostedExport,378,164).valid,false);
  assert.equal(compareInkBands([...hosted,[150,151]],164,hostedExport,378,164).valid,false);
  const displaced=hostedExport.map(([top,bottom],i)=>i===4?[top+15,bottom+15]:[top,bottom]);
  assert.equal(compareInkBands(hosted,164,displaced,378,164).valid,false);
  assert.deepEqual(groupInkBands(hosted,164,164),[[27,36],[50,60],[75,84],[98,107],[125,132]]);
});
