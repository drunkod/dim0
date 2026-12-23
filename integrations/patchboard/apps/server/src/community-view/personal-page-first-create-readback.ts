import { z } from "zod";

const pageId = z.string().regex(/^[0-9a-f]{32}$/);
const lifetimeId = z.string().uuid();
const historicalReceipt = z.object({
  receiptId: z.string().uuid(),
  pageId,
  bornLifetimeId: lifetimeId,
});
const matchesBirth = z.object({
  kind: z.literal("matches_birth"),
  pageId,
  lifetimeId,
});
const currentBinding = z.discriminatedUnion("kind",[
  matchesBirth,
  z.object({kind:z.literal("different")}),
  z.object({kind:z.literal("unverified")}),
]);
const historicalEvidence = z.object({
  kind: z.literal("historical_commit"),
  receipt: historicalReceipt,
  current: z.unknown(),
});

export type PageFirstCreateHistoricalMatch = Readonly<z.infer<typeof historicalReceipt>>;
export type PageFirstCreateCurrentBinding = Readonly<z.infer<typeof currentBinding>>;
export type PageFirstCreateReadbackEvidence =
  | { kind: "outcome_unknown" }
  | { kind: "historical_commit"; receipt: PageFirstCreateHistoricalMatch; current: PageFirstCreateCurrentBinding };
export type PageFirstCreateReadback =
  | Readonly<{ kind: "outcome_unknown"; current: {kind:"unverified"}; settlesPendingCommand: false }>
  | Readonly<{ kind: "historical_commit"; current: PageFirstCreateCurrentBinding; settlesPendingCommand: false }
      & PageFirstCreateHistoricalMatch>;

const unverified = Object.freeze({kind:"unverified"} as const);
const unknown = Object.freeze({kind:"outcome_unknown",current:unverified,settlesPendingCommand:false} as const);

/** Wire projection for server-supplied evidence from one validated Board/actor
 * context. Shape checks here are not grant, Board, or command authorization.
 * Receipt history is independent of evidence about today's binding and cannot
 * settle an earlier pending command or confer read/write authority. */
export function presentPageFirstCreateReadback(evidence: PageFirstCreateReadbackEvidence): PageFirstCreateReadback {
  const historical = historicalEvidence.safeParse(evidence);
  if (!historical.success) return unknown;
  const { receipt, current: rawBinding } = historical.data;
  const current = currentBinding.safeParse(rawBinding);
  let presented: PageFirstCreateCurrentBinding = unverified;
  if (current.success) {
    if (current.data.kind === "different") presented = Object.freeze({kind:"different"});
    if (current.data.kind === "matches_birth" &&
        current.data.pageId === receipt.pageId && current.data.lifetimeId === receipt.bornLifetimeId)
      presented = Object.freeze({kind:"matches_birth",pageId:receipt.pageId,lifetimeId:receipt.bornLifetimeId});
  }
  return Object.freeze({kind:"historical_commit",...receipt,current:presented,settlesPendingCommand:false});
}
