# Wave68 05-stripe-event-entitlements
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/2084bdf6f0cd68b596ce0ca3bc7a843152770634
Prior acceptance https://github.com/drunkod/dim0/blob/2084bdf6/docs/migration/wave67/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Original subscription handling https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/billing.py#L280 and https://docs.stripe.com/webhooks#event-ordering . Never sort Stripe events by created. Resolve a unique canonical customer binding, read current provider subscription list, CAS captured stripeRevision and binding version inside receipt+entitlement transaction, refetch after confirmed concurrent conflict. Exact event ID/fingerprint replay returns prior revision, no provider read. Ignore unknown customer. Map configured price only; preserve past_due grace and cancel expiry; ambiguous multiple live subs refuse. Update existing summary from same canonical account, enable test-only checkout/portal flags and return prior request identity for UI retry. No provider secrets or production payment.
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/jazz-billing.ts output/integrations/patchboard/apps/server/src/jazz-billing.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/jazz-billing.ts output/integrations/patchboard/apps/server/src/jazz-billing.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/jazz-billing.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/stripe-test-events.ts output/integrations/patchboard/apps/server/src/stripe-test-events.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/stripe-test-events.ts output/integrations/patchboard/apps/server/src/stripe-test-events.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/stripe-test-events.ts
