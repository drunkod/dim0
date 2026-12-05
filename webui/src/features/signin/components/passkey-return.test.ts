import {describe,expect,it} from "vitest"
import {jazzPasskeyReturn} from "./passkey-return"

const origin="https://sashai.example"
const topic="11111111111141118111111111111111",issue="22222222-2222-4222-8222-222222222222"
describe("Jazz passkey return destination",()=>{
  it("preserves boards, chats and all three existing subscription routes",()=>{
    for(const path of ["/boards/"+issue,"/chats","/chats/"+issue,"/settings/billing","/settings/billing/","/subscriptions","/subscriptions/"+topic,"/subscriptions/"+topic+"/newsfeeds/"+issue+"?from=history#article"])
      expect(jazzPasskeyReturn(path,origin)?.href).toBe(origin+path)
  })
  it("rejects foreign, malformed and unrecognized subscription paths",()=>{
    for(const path of [null,"https://other.invalid/subscriptions","//other.invalid/subscriptions","/\\other.invalid/subscriptions","/subscriptions/not-an-id","/subscriptions/"+topic+"/unknown","/subscriptions/"+topic+"/newsfeeds","/subscriptions/"+topic+"/newsfeeds/"+issue+"/extra","/settings"])
      expect(jazzPasskeyReturn(path,origin)).toBeNull()
  })
})
