import type {DatabaseSync} from "node:sqlite";
import type {IdentityDeletionPort} from "./account-deletion-recovery.ts";
import type {DeletionIdentity} from "./account-deletion-identity.ts";
type Context=Awaited<(typeof import("../private-auth/auth.ts"))["auth"]["$context"]>;
const subjectModels=["oauthAccessToken","oauthRefreshToken","oauthConsent","passkey","session","account"] as const;
/** Installed Better Auth 1.7.1 adapter, unmounted. Do not cascade delete
 * an account-owned OAuth client that may serve other independent users. */
export function betterAuthDeletionPort(ctx:Context,sql:DatabaseSync,assertGlobalQuiesced:(identity:DeletionIdentity)=>Promise<void>):IdentityDeletionPort{
  const ownsClient=(subject:string)=>Boolean(sql.prepare("SELECT 1 FROM oauthClient WHERE userId=? LIMIT 1").get(subject));
  const assertEligible=async(subject:string)=>{if(ownsClient(subject))throw Error("OAUTH_CLIENT_OWNERSHIP_REQUIRES_RESOLUTION")};
  const finalized=async(subject:string)=>{
    if(ownsClient(subject)||await ctx.internalAdapter.findUserById(subject))return false;
    return subjectModels.every(model=>!sql.prepare("SELECT 1 FROM "+model+" WHERE userId=? LIMIT 1").get(subject));
  };
  return {assertEligible,assertGlobalQuiesced,finalized,async finalize(subject){
    await assertEligible(subject);
    for(const model of ["oauthAccessToken","oauthRefreshToken","oauthConsent","passkey"] as const)
      await ctx.adapter.deleteMany({model,where:[{field:"userId",value:subject}]});
    // Real provider's user deletion also deletes session/account rows.
    await ctx.internalAdapter.deleteUser(subject);
    if(!await finalized(subject))throw Error("IDENTITY_FINALIZATION_UNCONFIRMED");
  }};
}
