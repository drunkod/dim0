import assert from "node:assert/strict";
const stream=(data,dict="")=>{
  const bytes=Buffer.isBuffer(data)?data:Buffer.from(data);
  return Buffer.concat([Buffer.from("<< /Length "+bytes.length+" "+dict+" >>\nstream\n"),bytes,Buffer.from("\nendstream")]);
};
function pdf(objects){
  const parts=[Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n","latin1")],offsets=[0];
  let length=parts[0].length;
  for(const [index,object] of objects.entries()){
    offsets.push(length);
    const part=Buffer.concat([Buffer.from((index+1)+" 0 obj\n"),Buffer.isBuffer(object)?object:Buffer.from(object),Buffer.from("\nendobj\n")]);
    parts.push(part);length+=part.length;
  }
  parts.push(Buffer.from("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+
    offsets.slice(1).map(offset=>String(offset).padStart(10,"0")+" 00000 n \n").join("")+
    "trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+length+"\n%%EOF\n"));
  return Buffer.concat(parts);
}
const catalog="<< /Type /Catalog /Pages 2 0 R >>";
const pages="<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>";
const pageObject=(resource,contents)=>"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources "+resource+" /Contents "+contents+" 0 R >>";

const decoy="PAGE ONE DECOY";
export const fixtureKey="synthetic-wave111-ocr";
export const fixtureTitle="Wave111 research.pdf";
function textPdf(passage){
  const resource="<< /Font << /F1 5 0 R >> >>";
  return pdf([catalog,pages,pageObject(resource,6),pageObject(resource,7),"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    stream("BT /F1 24 Tf 72 650 Td ("+decoy+") Tj ET"),stream("BT /F1 24 Tf 72 650 Td ("+passage+") Tj ET")]);
}
export const pdfFixtures=[
  {kind:"initial",title:fixtureTitle,query:"cobalt",phrase:"The cobalt telescope is ready."},
  {kind:"replacement",title:fixtureTitle,query:"emerald",phrase:"The emerald observatory is ready."},
  {kind:"failure",title:"Wave111 failed.pdf",query:"magenta",phrase:"The magenta instrument is ready."},
].map(f=>({...f,buffer:textPdf(f.phrase),page_markdown:[decoy,f.phrase]}));
export function controlledOcrFetch(input,options){
  assert.equal(String(input),"https://api.mistral.ai/v1/ocr");
  assert.equal(options?.method,"POST");assert.equal(options?.redirect,"error");
  assert.equal(new Headers(options?.headers).get("authorization"),"Bearer "+fixtureKey);
  const body=JSON.parse(options.body),prefix="data:application/pdf;base64,";
  assert.equal(body.model,"mistral-ocr-latest");assert.equal(body.include_image_base64,false);
  assert.equal(body.document.type,"document_url");assert.ok(body.document.document_url.startsWith(prefix));
  const bytes=Buffer.from(body.document.document_url.slice(prefix.length),"base64");
  const fixture=pdfFixtures.find(f=>f.buffer.equals(bytes));assert.ok(fixture,"Unexpected PDF bytes");
  if(fixture.kind==="failure")return Response.json({fixture:"controlled upstream failure"},{status:500});
  return Response.json({pages:fixture.page_markdown.map((markdown,index)=>({index,markdown}))});
}
