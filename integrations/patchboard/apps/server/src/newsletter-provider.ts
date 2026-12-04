import {z} from "zod";

const httpUrl=z.string().max(2048).refine(value=>{
  try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password}catch{return false}
});
export const newsletterSource=z.object({
  type:z.literal("url"),url:httpUrl,title:z.string().max(1000).optional(),content:z.string().max(16000).optional(),
  favicon:httpUrl.optional(),coverImage:httpUrl.optional(),sourceDomain:z.string().max(300).optional(),
  publishedAt:z.string().max(80).optional(),tags:z.array(z.string().max(200)).max(30).optional(),score:z.number().int().optional(),
}).strict();
export const newsletterSources=z.array(newsletterSource).max(100);
export const newsletterTracker=z.object({
  description:z.string().max(12000),subTopics:z.array(z.string().max(500)).max(100),
  keywords:z.array(z.string().max(500)).max(300),seedSources:z.array(z.string().max(2048)).max(300),
}).strict();
export const generatedNewsletter=z.object({
  article:z.string().trim().min(1).max(240000),sources:newsletterSources.min(1),tracker:newsletterTracker,
}).strict();
export type GeneratedNewsletter=z.infer<typeof generatedNewsletter>;
export type NewsletterGenerationInput={topic:string;rawDescription:string;history:{url:string;title:string}[];tracker?:z.infer<typeof newsletterTracker>};
export class NewsletterProviderError extends Error{
  constructor(readonly code:"PROVIDER_UNAVAILABLE"|"PROVIDER_QUOTA"|"GENERATION_FAILED"){super(code);this.name="NewsletterProviderError"}
}
export type NewsletterProvider={configured:boolean;available:()=>Promise<boolean>;generate:(input:NewsletterGenerationInput)=>Promise<GeneratedNewsletter>};
type Env=Record<string,string|undefined>;
type Fetcher=(input:string|URL,init?:RequestInit)=>Promise<Response>;
const maxBytes=3*1024*1024;
async function boundedJson(response:Response):Promise<unknown>{
  if(Number(response.headers.get("content-length")||0)>maxBytes||!response.body)throw new NewsletterProviderError("GENERATION_FAILED");
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes){await reader.cancel();throw new NewsletterProviderError("GENERATION_FAILED")}chunks.push(value)}
    const bytes=Buffer.concat(chunks,total);return JSON.parse(bytes.toString("utf8")) as unknown;
  }catch{throw new NewsletterProviderError("GENERATION_FAILED")}
  finally{reader.releaseLock()}
}
/** Server operator configuration only; never accept an endpoint or key from
 * a browser. The service runs the original stateless Python pipeline. */
export function configuredNewsletterProvider(env:Env=process.env,fetcher:Fetcher=fetch):NewsletterProvider{
  let origin:string|undefined;
  const token=env.PATCHBOARD_NEWSFEED_PIPELINE_TOKEN?.trim();
  try{
    const u=new URL(env.PATCHBOARD_NEWSFEED_PIPELINE_URL??"");
    if((u.protocol==="https:"||(u.protocol==="http:"&&u.hostname==="127.0.0.1"))&&!u.username&&!u.password&&u.pathname==="/"&&!u.search&&!u.hash)origin=u.origin;
  }catch{/* unconfigured */}
  const configured=!!origin&&!!token;
  const call=async(path:string,input?:NewsletterGenerationInput)=>{
    if(!configured)throw new NewsletterProviderError("PROVIDER_UNAVAILABLE");
    let response:Response;
    try{response=await fetcher(origin+path,{
      method:input?"POST":"GET",headers:{authorization:"Bearer "+token,...(input?{"content-type":"application/json"}:{})},
      ...(input?{body:JSON.stringify(input)}:{}),redirect:"error",cache:"no-store",
      signal:AbortSignal.timeout(input?300000:3000),
    })}catch{throw new NewsletterProviderError("PROVIDER_UNAVAILABLE")}
    if(response.status===429)throw new NewsletterProviderError("PROVIDER_QUOTA");
    if(response.status===503)throw new NewsletterProviderError("PROVIDER_UNAVAILABLE");
    if(!response.ok)throw new NewsletterProviderError("GENERATION_FAILED");
    return boundedJson(response);
  };
  return {configured,
    available:async()=>{if(!configured)return false;try{return z.object({available:z.boolean()}).strict().parse(await call("/capabilities")).available}catch{return false}},
    generate:async input=>{
      const parsed=generatedNewsletter.safeParse(await call("/generate",input));
      if(!parsed.success)throw new NewsletterProviderError("GENERATION_FAILED");
      return parsed.data;
    },
  };
}
