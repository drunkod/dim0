export type DocumentBillingPlan="free"|"basic"|"plus";
export type JazzQuotaNodeType="document"|"applet"|"mini-app"|"code-sandbox";
const limits:Record<JazzQuotaNodeType,Record<DocumentBillingPlan,number>>={
  document:{free:3,basic:10,plus:25},
  applet:{free:10,basic:20,plus:100},
  "mini-app":{free:10,basic:20,plus:100},
  "code-sandbox":{free:30,basic:60,plus:300},
};
export const jazzQuotaNodeTypes=Object.freeze(["document","applet","mini-app","code-sandbox"] as const);
export function jazzNodeLimit(type:JazzQuotaNodeType,plan:DocumentBillingPlan,enabled:boolean):number|null{
  return enabled?limits[type][plan]:null;
}
export const jazzDocumentLimit=(plan:DocumentBillingPlan,enabled:boolean):number|null=>jazzNodeLimit("document",plan,enabled);
export function jazzQuotaNodeType(kind:string,payload:unknown):JazzQuotaNodeType|null{
  if(kind!=="node"||!payload||typeof payload!=="object"||Array.isArray(payload))return null;
  const p=payload as Record<string,unknown>;
  if(p.type==="document")return "document";
  if(p.type!=="note"||!p.style||typeof p.style!=="object"||Array.isArray(p.style))return null;
  const type=(p.style as Record<string,unknown>).type;
  return type==="applet"||type==="mini-app"||type==="code-sandbox"?type:null;
}
