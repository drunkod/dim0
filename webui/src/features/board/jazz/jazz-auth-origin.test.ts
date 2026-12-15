// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest"

const fixtures = vi.hoisted(() => ({
  createAuthClient: vi.fn(),
  addPasskey: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  remember: vi.fn(),
  forget: vi.fn(),
  clearLocale: vi.fn(),
}))
vi.mock("better-auth/client", () => ({createAuthClient: fixtures.createAuthClient}))
vi.mock("@better-auth/passkey/client", () => ({passkeyClient: () => ({id:"passkey"})}))
vi.mock("@/i18n", () => ({clearAccountLocale: fixtures.clearLocale}))
vi.mock("./jazz-offline-identity", () => ({
  rememberVerifiedOfflineIdentity: fixtures.remember, forgetOfflineIdentity: fixtures.forget,
}))
async function load(protocol:string,origin:string) {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubGlobal("window", {location:{protocol,origin}})
  const fetch=vi.fn()
  vi.stubGlobal("fetch",fetch)
  fixtures.createAuthClient.mockReturnValue({
    passkey:{addPasskey:fixtures.addPasskey},signIn:{passkey:fixtures.signIn},signOut:fixtures.signOut,
  })
  const auth=await import("./jazz-auth-client")
  return {auth,fetch}
}
afterEach(()=>vi.unstubAllGlobals())

describe("Jazz auth origin boundary",()=>{
  it("custom-protocol module imports without constructing an auth client or making a request",async()=>{
    const {auth,fetch}=await load("tauri:","tauri://localhost")
    expect(fixtures.createAuthClient).not.toHaveBeenCalled()
    for(const action of [auth.currentJazzIdentity,auth.createJazzAccount,auth.signInToJazz,auth.signOutOfJazz]){
      await expect(action()).rejects.toThrow("Jazz account connection is unavailable")
    }
    expect(fetch).not.toHaveBeenCalled()
    expect(fixtures.createAuthClient).not.toHaveBeenCalled()
    expect(fixtures.remember).not.toHaveBeenCalled()
    expect(fixtures.forget).not.toHaveBeenCalled()
  })
  for(const origin of ["https://example.test","http://localhost:1420"]){
    it("preserves same-origin browser/dev identity and lazy passkey client at "+origin,async()=>{
      const {auth,fetch}=await load(new URL(origin).protocol,origin)
      const identity={id:"subject",name:"Fixture",accountId:"account"}
      fetch.mockResolvedValue({ok:true,json:async()=>({signedIn:true,...identity})})
      expect(fixtures.createAuthClient).not.toHaveBeenCalled()
      expect(await auth.currentJazzIdentity()).toEqual(identity)
      expect(fetch).toHaveBeenCalledWith("/patchboard-private/api/me",{credentials:"include",cache:"no-store"})
      expect(fixtures.createAuthClient).not.toHaveBeenCalled()
      fixtures.signIn.mockResolvedValue({error:null,data:{user:{id:identity.id},session:{userId:identity.id}}})
      expect(await auth.signInToJazz()).toEqual(identity)
      expect(fixtures.createAuthClient).toHaveBeenCalledWith({baseURL:origin,basePath:"/patchboard-auth",plugins:[{id:"passkey"}]})
      await auth.signInToJazz()
      expect(fixtures.createAuthClient).toHaveBeenCalledTimes(1)
      fixtures.signOut.mockResolvedValue({error:null})
      await auth.signOutOfJazz()
      expect(fixtures.signOut).toHaveBeenCalledTimes(1)
      expect(fixtures.forget).toHaveBeenCalledTimes(1)
      expect(fixtures.clearLocale).toHaveBeenCalledTimes(1)
    })
  }
})
