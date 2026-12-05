import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "accountStripeBindings": true,
    "accountStripeEvents": true,
  },
  migrate: {
    "accountBillingStates": {
      "stripeRevision": m.add.int({ default: 0 }),
    },
  },
  fromHash: "49bd1b887e6e",
  toHash: "472f18ac7b89",
  from: {
  "accountBillingStates": s.table({
    "accountId": s.uuid(),
    "plan": s.enum("free", "basic", "plus"),
    "status": s.enum("active", "trialing", "past_due", "canceled", "incomplete"),
    "cancelAtPeriodEnd": s.boolean().default(false),
    "periodStartMs": s.float().optional(),
    "periodEndMs": s.float().optional(),
    "boardQuotaVersion": s.int().default(1),
  }, {

  }).indexOnly(["accountId"])
},
  to: {
  "accountBillingStates": s.table({
    "accountId": s.uuid(),
    "plan": s.enum("free", "basic", "plus"),
    "status": s.enum("active", "trialing", "past_due", "canceled", "incomplete"),
    "cancelAtPeriodEnd": s.boolean().default(false),
    "periodStartMs": s.float().optional(),
    "periodEndMs": s.float().optional(),
    "boardQuotaVersion": s.int().default(1),
    "stripeRevision": s.int().default(0),
  }, {

  }).indexOnly(["accountId"]),
  "accountStripeBindings": s.table({
    "accountId": s.uuid(),
    "customerId": s.string(),
    "checkoutRequestId": s.string(),
    "checkoutPlan": s.enum("basic", "plus"),
    "checkoutPriceId": s.string(),
    "checkoutOrigin": s.string(),
    "startedAtMs": s.float(),
    "checkoutSessionId": s.string(),
    "version": s.int(),
  }, {

  }).indexOnly(["accountId","customerId"]),
  "accountStripeEvents": s.table({
    "accountId": s.uuid(),
    "eventId": s.string(),
    "fingerprint": s.string(),
    "stripeRevision": s.int(),
    "plan": s.enum("free", "basic", "plus"),
    "status": s.enum("active", "trialing", "past_due", "canceled", "incomplete"),
  }, {

  }).indexOnly(["accountId","eventId"])
},
});
