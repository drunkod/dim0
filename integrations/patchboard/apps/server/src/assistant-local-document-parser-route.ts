import {documentParserCapabilities,parseConfiguredDocument,readBoundedPdf,DocumentParserError} from "./assistant-document-parser.ts";
import {isManagedRunId} from "./assistant-managed-model-route.ts";

export type LocalParserScope={subjectId:string;accountId:string};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
/** Explicit deployment-funded lane; not the unbound subscription-meter port. */
export function localDocumentParserAvailable(env:Record<string,string|undefined>=process.env):boolean{
  return env.SASH_AI_LOCAL_MISTRAL_OCR==="1"&&documentParserCapabilities(env).managed;
}
/** Called only after verified Better Auth session and canonical account lookup.
 * No board identifier, provider credential from the browser, or server storage.
 * The standalone import ID is correlation, not an authorization or replay key. */
export async function localDocumentParserRequest(request:Request,scope:LocalParserScope,verify:()=>Promise<boolean>):Promise<Response>{
  const url=new URL(request.url);
  if(request.headers.get("x-expected-account-id")!==scope.accountId||
    request.headers.get("x-expected-subject-id")!==scope.subjectId)return json({error:"ACCOUNT_CHANGED"},403);
  if(url.search||request.headers.has("x-provider-key"))return json({error:"INVALID_LOCAL_PARSER_REQUEST"},400);
  if(request.method!=="GET"&&request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
  const current=async()=>!request.signal.aborted&&await verify()&&!request.signal.aborted;
  if(!await current())return json({error:"ACCOUNT_CHANGED"},403);
  if(request.method==="GET")return json({provider:"mistral",available:localDocumentParserAvailable()});
  if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
  if(!isManagedRunId(request.headers.get("x-import-id"))||request.headers.get("content-type")!=="application/pdf")
    return json({error:"INVALID_LOCAL_PARSER_REQUEST"},400);
  if(!localDocumentParserAvailable())return json({error:"LOCAL_PARSER_UNAVAILABLE"},503);
  try{
    const bytes=await readBoundedPdf(request);
    if(!await current())return json({error:"ACCOUNT_CHANGED"},403);
    if(!localDocumentParserAvailable())return json({error:"LOCAL_PARSER_UNAVAILABLE"},503);
    const parsed=await parseConfiguredDocument(bytes);
    if(!await current())return json({error:"ACCOUNT_CHANGED"},403);
    return json(parsed);
  }catch(error){
    if(error instanceof DocumentParserError)return json({error:error.message},error.status);
    return json({error:"LOCAL_PARSER_UNAVAILABLE"},503);
  }
}
