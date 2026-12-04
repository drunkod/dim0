import {z} from "zod";
import type {Db} from "jazz-tools";
import {configuredNewsletterProvider,type NewsletterProvider} from "./newsletter-provider.ts";
import {generateNewsletter,listNewsletters,readNewsletter,mutateNewsletter,newsletterId,NewsletterConflict} from "./newsletters.ts";

const root="/patchboard-private/api/subscriptions/newsfeeds";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
async function body(request:Request){
  const limit=1024*1024;
  if(Number(request.headers.get("content-length")||0)>limit)throw new SyntaxError("Request too large");
  const text=await request.text();if(Buffer.byteLength(text,"utf8")>limit)throw new SyntaxError("Request too large");
  return JSON.parse(text) as unknown;
}
/** Only reached after the existing private Better Auth session resolution. */
export async function newsletterRequest(request:Request,db:Db,accountId:string,provider:NewsletterProvider=configuredNewsletterProvider()){
  const url=new URL(request.url),path=url.pathname,params=url.searchParams;
  if(request.headers.get("x-expected-account-id")!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
  try{
    if(path===root+"/capabilities"&&request.method==="GET")return json({accountId,available:await provider.available()});
    if(path===root&&request.method==="GET")return json(await listNewsletters(db,accountId,newsletterId.parse(params.get("subscription_id"))));
    if(path===root+"/read"&&request.method==="GET")return json(await readNewsletter(db,accountId,newsletterId.parse(params.get("subscription_id")),newsletterId.parse(params.get("issue_id"))));
    if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
    if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
    if(path===root+"/generate"){
      const result=await generateNewsletter(db,accountId,await body(request),provider);
      if(!result.replayed&&result.issue.status==="failed"){
        const error=result.issue.failure;
        return json({...result,error},error==="PROVIDER_QUOTA"?429:error==="PROVIDER_UNAVAILABLE"?503:error==="TOPIC_CHANGED"?409:502);
      }
      return json(result,result.replayed?200:201);
    }
    if(path===root+"/mutate")return json(await mutateNewsletter(db,accountId,await body(request)));
    return json({error:"NOT_FOUND"},404);
  }catch(error){
    if(error instanceof z.ZodError||error instanceof SyntaxError)return json({error:"INVALID_INPUT"},400);
    if(error instanceof NewsletterConflict){
      const code=error.code,status=code==="TOPIC_NOT_FOUND"||code==="ISSUE_NOT_FOUND"?404:
        code==="COMMIT_OUTCOME_UNKNOWN"||code==="PROVIDER_UNAVAILABLE"?503:409;
      return json({error:code,...(code==="COMMIT_OUTCOME_UNKNOWN"?{retry_same_request_only:true}:{})},status);
    }
    throw error;
  }
}
