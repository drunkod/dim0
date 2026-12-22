import type { Db } from "jazz-tools";
import type { createPagePersonalizationWriteFence, PageReservationOutcome } from "./account-adapters/personal-page-write-fence.ts";
import { readVerifiedPersonalPageBinding } from "./community-view/personal-page-binding.ts";
import { createPersonalPageJazzStorage, type PageBinding } from "./personal-page-jazz-storage.ts";
import { fingerprintInput, parseCommand, sameScope, type Receipt, type Snapshot } from "./page-private-contract.ts";

/** Only an already-authenticated server host may construct this snapshot. No HTTP body fields. */
export type VerifiedPersonalPageGrant = PageBinding & Readonly<{
  grantId: string; grantVersion: number; subjectId: string; clientId: string; resource: string;
}>;
type WriteFence = NonNullable<ReturnType<typeof createPagePersonalizationWriteFence>>;
type FenceGrant = Parameters<WriteFence["write"]>[0];
export type VerifiedPersonalPageWriteGrant = VerifiedPersonalPageGrant & Pick<FenceGrant, "expiresAtMs" | "tokenScopes">;
type Authority = Readonly<{
  assertLiveGrant(grant: VerifiedPersonalPageGrant, scope: "page:personalize"): void;
}>;
type Reply<T> = (result: T) => undefined;
type SaveResult = Exclude<PageReservationOutcome, { kind: "committed" }> |
  Readonly<{ kind: "committed"; leaseReleased: boolean; reply: "attempted" | "unconfirmed" }>;

function exact(a: PageBinding, b: PageBinding): boolean {
  return sameScope(a, b) && a.layerId === b.layerId &&
    a.lifetimeId === b.lifetimeId && a.membershipEpoch === b.membershipEpoch;
}

/** Unmounted seam. Enable only from a reviewed server composition; by default
 * there is no provider and even an enabled read profile has no save method.
 * This module does not implement/authenticate the authority or the durable fence. */
export function createPersonalPageProvider(db: Db, authority: Authority, options?: Readonly<{
  enabled?: boolean; verifiedWriteFence?: Pick<WriteFence, "write">;
}>) {
  if (options?.enabled !== true) return undefined;
  const fence = options.verifiedWriteFence;
  const assertNew = (grant: VerifiedPersonalPageGrant) => authority.assertLiveGrant(grant, "page:personalize");

  function storeFor(grant: VerifiedPersonalPageGrant, check: () => void) {
    const store = createPersonalPageJazzStorage(db, {
      async resolveCanonicalPageInTransaction(tx, target) {
        if (!sameScope(target, grant) || target.layerId !== grant.layerId) throw Error("PAGE_SCOPE_MISMATCH");
        const verified = await readVerifiedPersonalPageBinding(tx, { ...target, expectedLifetimeId: grant.lifetimeId });
        return { accountId: verified.accountId, boardId: verified.boardId, pageId: verified.pageId };
      },
      checkOriginalGrant(binding) {
        if (!exact(binding, grant)) throw Error("PAGE_SCOPE_MISMATCH");
        check();
      },
    }, { enabled: true });
    if (!store) throw Error("PAGE_PROVIDER_UNAVAILABLE");
    return store;
  }

  return {
    async read(original: VerifiedPersonalPageGrant, reply: Reply<Snapshot>): Promise<void> {
      const grant = Object.freeze({ ...original });
      assertNew(grant);
      const result = await storeFor(grant, () => assertNew(grant)).read(grant);
      assertNew(grant);
      reply(result); // synchronous handoff, not a delivery acknowledgement
    },
    ...(fence ? { async save(original: VerifiedPersonalPageWriteGrant, raw: unknown, reply: Reply<Receipt>): Promise<SaveResult> {
      const grant = Object.freeze({ ...original, tokenScopes: Object.freeze([...original.tokenScopes]) });
      const command = parseCommand(raw);
      if (command.membershipEpoch !== grant.membershipEpoch) throw Error("PAGE_MEMBERSHIP_CHANGED");
      assertNew(grant);
      const { grantId, grantVersion, subjectId, clientId, resource, expiresAtMs, tokenScopes,
        accountId, boardId, pageId, layerId, lifetimeId, membershipEpoch } = grant;
      const verified: FenceGrant = { grantId, grantVersion, subjectId, clientId, resource, expiresAtMs, tokenScopes,
        binding: { accountId, boardId, pageId, layerId, lifetimeId, membershipEpoch } };
      let outcome: PageReservationOutcome;
      try {
        let used = false;
        // The SQLite fence creates and settles the sole lease. This provider never
        // reserves or releases a second row and keeps the permit inside this Save.
        outcome = await fence.write(verified, command, (binding, admitted, permit) => {
          if (used || !exact(binding, grant) || fingerprintInput(admitted) !== fingerprintInput(command))
            throw Error("PAGE_SAVE_ADMISSION_LOST");
          used = true;
          return storeFor(grant, () => permit(binding)).save(binding, admitted);
        });
      } catch {
        // A failure crossing this boundary cannot prove lack of a durable attempt.
        return { kind: "unknown" };
      }
      if (outcome.kind !== "committed") return outcome;
      const confirmed = { kind: "committed" as const, leaseReleased: outcome.leaseReleased };
      if (!outcome.leaseReleased) return { ...confirmed, reply: "unconfirmed" };
      try {
        // Do not reuse the one-attempt permit for readback or sending the receipt.
        await storeFor(grant, () => assertNew(grant)).read(grant);
        assertNew(grant);
        reply(outcome.receipt);
        return { ...confirmed, reply: "attempted" };
      } catch {
        return { ...confirmed, reply: "unconfirmed" };
      }
    } } : {}),
  };
}
