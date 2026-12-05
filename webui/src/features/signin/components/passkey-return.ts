const resourceId="(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})"
const newsletterPath=new RegExp("^/subscriptions(?:/"+resourceId+"(?:/newsfeeds/"+resourceId+")?)?/?$","i")

/** Preserve the existing boards/chats destinations and the three original
 * subscription routes. Accept only same-origin local absolute paths. */
export function jazzPasskeyReturn(destination:string|null,origin:string):URL|null{
  if(!destination?.startsWith("/")||destination.startsWith("//"))return null
  try{
    const target=new URL(destination,origin),path=target.pathname
    if(target.origin!==origin)return null
    if(path.startsWith("/boards/")||path==="/chats"||path.startsWith("/chats/")||newsletterPath.test(path)||path==="/settings/billing"||path==="/settings/billing/")return target
  }catch{/* malformed input */}
  return null
}
