# Wave68 03-stripe-test-sessions
Issue https://github.com/drunkod/dim0/issues/130
Pinned source https://github.com/drunkod/dim0/tree/2084bdf6f0cd68b596ce0ca3bc7a843152770634
Prior acceptance https://github.com/drunkod/dim0/blob/2084bdf6/docs/migration/wave67/acceptance.md
Architect supplied exact files under expected/. Links are human provenance, not browsing tasks. No network, independent design, edits, builds, tests, commits or pushes. Execute these exact copy and comparison commands only.
Original Stripe client/checkout https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/utils/billing/stripe_client.py and https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/billing.py#L68; Stripe idempotency https://docs.stripe.com/api/idempotent_requests. Add only server-only test customer binding, event receipt and stripeRevision on canonical billing state. Fixed HTTPS Stripe API host, explicit test-only secret and separate flag; no live payment or arbitrary redirect. Reserve exact account/request/plan/price/origin before provider calls; stable hashed idempotency keys, refuse unconfirmed retries after 20h and competing/new checkouts rather than double bill. Provider response customer and test mode verified. Portal uses own canonical binding only. This deliberately supports one checkout reservation per account until later explicit terminal-session recovery. Integrator generates migration.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/schema.ts
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/stripe-test-client.ts output/integrations/patchboard/apps/server/src/stripe-test-client.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/stripe-test-client.ts output/integrations/patchboard/apps/server/src/stripe-test-client.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/stripe-test-client.ts
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/stripe-test-sessions.ts output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/stripe-test-sessions.ts output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/stripe-test-sessions.ts
